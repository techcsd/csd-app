import { inject, Injectable, signal } from '@angular/core';
import { ArranqueService } from './arranque.service';
import { Preferences } from '@capacitor/preferences';
import { SupabaseService } from './supabase.service';
import { rutaPendienteDeWeb } from '../util/ruta-pendiente.util';
import { NotifSoundService } from './notif-sound.service';

/**
 * BK1 — estado por tipo del panel de Avisos: el catálogo (sgc.notif_tipo) mezclado
 * con la preferencia propia del usuario Y con si Administración lo apagó. Permite
 * distinguir "lo apagué yo" (silenciado_por_mi) de "lo apagó Administración"
 * (deshabilitado_por_admin), la 4ª regla aplicada a un control: no ofrecer un switch
 * que el servidor va a ignorar. Viene de la RPC `mis_notif_estado()`.
 */
export interface NotifEstado {
  tipo: string;
  etiqueta: string;
  descripcion: string | null;
  es_operativa: boolean;
  orden: number;
  silenciado_por_mi: boolean;
  deshabilitado_por_admin: boolean;
  /** BT6 — ¿ESTE usuario puede silenciar este aviso? (aunque sea operativo). Viene de
   *  `mis_preferencias().notif[].silenciable` (= `puede_silenciar_notif`). Solo yo /
   *  Gerencia / usuarios elegidos pueden apagar las alarmas semanales. */
  silenciable?: boolean;
  /** CA1 — Tecnología/Administración silenció este aviso PARA este usuario (pref escrita
   *  por un admin con `set_notif_pref_de`). Se muestra "Silenciada por Tecnología" y el
   *  interruptor queda bloqueado. Viene de `mis_notif_operativas().silenciada_por_admin`. */
  silenciada_por_admin?: boolean;
}

/**
 * CA1 — estado operativo de un aviso desde `mis_notif_operativas()`: si el usuario lo
 * tiene ACTIVO y si Tecnología lo silenció para él. Lo usa el gate de alarmas nativas
 * (no sonar si `activa=false` o `silenciada_por_admin`) y el panel de Notificaciones.
 */
export interface NotifOperativa {
  tipo: string;
  activa: boolean;
  etiqueta: string;
  descripcion: string | null;
  silenciable: boolean;
  silenciada_por_admin: boolean;
}

/** AE — un aviso in-app (sgc.notificaciones). */
export interface Notificacion {
  id: string;
  tipo: string;
  titulo: string;
  mensaje: string | null;
  ruta: string | null;
  leida: boolean;
  created_at: string;
  // AQ1/AQ6 — deep-link a la entidad asociada (echada, conduce, ruta, versión…).
  referencia_id?: string | null;
  referencia_tipo?: string | null;
}

/**
 * AE — Lector de avisos in-app (sgc.notificaciones). Hasta ahora las notificaciones
 * (p. ej. "firma pendiente", cierres de compra) solo las consumía la web; esto las
 * trae a la app. RLS: cada quien ve/actualiza SOLO los suyos (usuario_id=auth.uid()).
 */
@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private supabase = inject(SupabaseService);
  private arranque = inject(ArranqueService); // DS-45 — lectura de arranque compartida
  private sound = inject(NotifSoundService);

  private _noLeidas = signal(0);
  noLeidas = this._noLeidas.asReadonly();

  /**
   * AM4 — tick que incrementa con CADA aviso nuevo que llega por realtime. Las
   * pantallas de datos vivos (Pendiente entrega, Mis rutas, Por confirmar…) lo
   * observan para refetchear al instante cuando el server notifica un cambio
   * (p. ej. una transferencia aceptada avisa a emisor Y receptor con tipo
   * 'transporte'), sin depender de que el usuario vuelva a foreground.
   */
  private _tick = signal(0);
  tick = this._tick.asReadonly();
  /** Tipo del último aviso recibido por realtime (para filtrar reacciones). */
  private _lastTipo = signal<string | null>(null);
  lastTipo = this._lastTipo.asReadonly();

  // AT23 — tipos de aviso que el usuario silenció (se ocultan de la bandeja Y del
  // badge, solo para él; no cambia a quién le llega el evento). Cache en memoria.
  private _silenced = signal<Set<string>>(new Set());
  private prefsCargadas = false;

  /** AT23 — carga (una vez) los tipos silenciados del usuario. Best-effort. */
  private async ensurePrefs(): Promise<Set<string>> {
    if (this.prefsCargadas) return this._silenced();
    try {
      const { data } = await this.supabase.client.rpc('mis_notif_prefs');
      const s = new Set<string>();
      for (const r of (data as { tipo: string; silenciado: boolean }[]) ?? []) {
        if (r.silenciado) s.add(r.tipo);
      }
      this._silenced.set(s);
    } catch {
      /* best-effort: sin prefs, no se silencia nada */
    }
    this.prefsCargadas = true;
    return this._silenced();
  }

  /** AT23 — todas las preferencias del usuario (para la pantalla de ajustes). */
  async misNotifPrefs(): Promise<{ tipo: string; silenciado: boolean }[]> {
    const { data, error } = await this.supabase.client.rpc('mis_notif_prefs');
    if (error) throw new Error(error.message);
    return (data as { tipo: string; silenciado: boolean }[]) ?? [];
  }

  /**
   * BK1 — estado completo del panel de Avisos: catálogo (sgc.notif_tipo) + mi
   * preferencia + si Administración lo apagó, en UNA lectura (RPC `mis_notif_estado`).
   * Reemplaza la lista de tipos hardcodeada del cliente por la fuente de verdad del
   * padre (así aparecen también chat/soporte/alarmas/notas). Lanza si falla; la
   * pantalla cae a una lista de respaldo.
   */
  async misNotifEstado(): Promise<NotifEstado[]> {
    const { data, error } = await this.supabase.client.rpc('mis_notif_estado');
    if (error) throw new Error(error.message);
    return (data as NotifEstado[]) ?? [];
  }

  /**
   * BT6 — tipos de aviso que ESTE usuario puede silenciar (incluye alarmas operativas
   * cuando está autorizado). Lee `mis_preferencias().notif[].silenciable`. Detrás de
   * comprobación de capacidad: si el campo `notif` no viene (RPC vieja), devuelve un
   * set vacío → la UI cae al comportamiento actual ("Siempre activa" para operativas).
   */
  async misNotifSilenciables(): Promise<Set<string>> {
    const out = new Set<string>();
    try {
      const { data, error } = await this.arranque.preferencias();
      if (error) return out;
      const notif = (data as { notif?: { tipo: string; silenciable?: boolean }[] } | null)?.notif;
      if (!Array.isArray(notif)) return out;
      for (const n of notif) if (n?.silenciable && n.tipo) out.add(n.tipo);
    } catch {
      /* capacidad ausente → set vacío (comportamiento actual) */
    }
    return out;
  }

  // ── CA1 — estado operativo de avisos + gate de alarmas nativas ───────────────
  private static readonly OPERATIVAS_PREF = 'notif_operativas_v1';
  private _operativas = signal<NotifOperativa[] | null>(null);
  private operativasCargadas = false;

  /**
   * CA1 — `mis_notif_operativas()` (catálogo + `activa` + `silenciada_por_admin`) con
   * cache local: memoria durante la sesión y `Preferences` para el arranque offline
   * (la alarma dominical se evalúa al abrir la app, a veces sin señal). Refresco: al
   * login (`iniciarRealtime`) y cuando se fuerza. Best-effort: sin red, se queda con la
   * última cache; sin nada, lista vacía → el gate NO suprime (no silenciar de más).
   */
  async misNotifOperativas(force = false): Promise<NotifOperativa[]> {
    if (!force && this.operativasCargadas && this._operativas()) return this._operativas()!;
    // 1) siembra desde Preferences (offline / primer arranque) si aún no hay nada.
    if (!this._operativas()) {
      try {
        const { value } = await Preferences.get({ key: NotificacionesService.OPERATIVAS_PREF });
        if (value) this._operativas.set(JSON.parse(value) as NotifOperativa[]);
      } catch {
        /* sin cache local */
      }
    }
    // 2) refresca de red (best-effort).
    try {
      const { data, error } = await this.supabase.client.rpc('mis_notif_operativas');
      if (!error && Array.isArray(data)) {
        const rows = data as NotifOperativa[];
        this._operativas.set(rows);
        this.operativasCargadas = true;
        try {
          await Preferences.set({ key: NotificacionesService.OPERATIVAS_PREF, value: JSON.stringify(rows) });
        } catch {
          /* persistencia best-effort */
        }
      }
    } catch {
      /* offline / sin sesión: nos quedamos con la cache (o vacío) */
    }
    return this._operativas() ?? [];
  }

  /** CA1 — refresca la cache de estado operativo (login / semanal). Best-effort. */
  async refreshOperativas(): Promise<void> {
    await this.misNotifOperativas(true).catch(() => {});
  }

  /**
   * CA1 — ¿la alarma nativa de este tipo debe SUPRIMIRSE para el usuario? True si él la
   * tiene apagada (`activa=false`) o Tecnología lo silenció (`silenciada_por_admin`).
   * Tipo desconocido / sin cache → false (no suprimir: la alarma sigue el comportamiento
   * actual). Cinturón-y-tirantes del filtro del servidor (PROMPT-70 F2).
   */
  async alarmaSuprimida(tipo: string): Promise<boolean> {
    const rows = await this.misNotifOperativas();
    const r = rows.find((x) => x.tipo === tipo);
    if (!r) return false;
    return r.activa === false || r.silenciada_por_admin === true;
  }

  /** AT23 — silencia/reactiva un tipo; actualiza la cache y el badge. */
  async setNotifPref(tipo: string, silenciado: boolean): Promise<void> {
    const { error } = await this.supabase.client.rpc('set_notif_pref', { p_tipo: tipo, p_silenciado: silenciado });
    if (error) throw new Error(error.message);
    this._silenced.update((s) => {
      const next = new Set(s);
      if (silenciado) next.add(tipo);
      else next.delete(tipo);
      return next;
    });
    this.prefsCargadas = true;
    void this.refreshNoLeidas();
  }

  /**
   * DH8 — "Requisiciones por correo": a diferencia de `setNotifPref` (que apaga
   * bandeja+push+correo juntos por tipo), esta preferencia SOLO controla el correo de
   * requisiciones (p. ej. Sonia no quiere el correo pero sigue viendo el aviso en la
   * app). Vive en `usuario_preferencias` (mismo contrato que `compa_flotante`/`tema`:
   * `mis_preferencias()` / `set_mi_preferencia`), NO en `sgc.notif_tipo`. true por
   * defecto hasta que se confirme lo contrario.
   */
  async emailRequisicionesActivo(): Promise<boolean> {
    try {
      const { data, error } = await this.arranque.preferencias();
      if (error || !data) return true;
      const v = (data as { notif_email_requisiciones?: unknown }).notif_email_requisiciones;
      return typeof v === 'boolean' ? v : true;
    } catch {
      return true;
    }
  }

  async setEmailRequisiciones(valor: boolean): Promise<void> {
    const { error } = await this.supabase.client.rpc('set_mi_preferencia', {
      p_clave: 'notif_email_requisiciones',
      p_valor: String(valor),
    });
    if (error) throw new Error(error.message);
  }

  /** Últimos avisos del usuario (no leídos primero). Online. AT23 — oculta los silenciados. */
  async getMisNotificaciones(limit = 50): Promise<Notificacion[]> {
    const { data, error } = await this.supabase.client
      .from('notificaciones')
      .select('id, tipo, titulo, mensaje, ruta, leida, created_at, referencia_id, referencia_tipo')
      .order('leida', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    const silenced = await this.ensurePrefs();
    const list = ((data as Notificacion[]) ?? []).filter((n) => !silenced.has(n.tipo)); // AT23
    this._noLeidas.set(list.filter((n) => !n.leida).length);
    return list;
  }

  /** Cuenta de no leídos (para el badge). Best-effort. AT23 — excluye los silenciados. */
  async refreshNoLeidas(): Promise<void> {
    const silenced = await this.ensurePrefs();
    let query = this.supabase.client
      .from('notificaciones')
      .select('id', { count: 'exact', head: true })
      .eq('leida', false);
    if (silenced.size) query = query.not('tipo', 'in', `(${[...silenced].join(',')})`); // AT23
    const { count, error } = await query;
    if (!error) this._noLeidas.set(count ?? 0);
  }

  async marcarLeida(id: string): Promise<void> {
    const { error } = await this.supabase.client
      .from('notificaciones')
      .update({ leida: true })
      .eq('id', id);
    if (error) throw new Error(error.message);
    this._noLeidas.update((n) => Math.max(0, n - 1));
  }

  async marcarTodasLeidas(): Promise<void> {
    const { error } = await this.supabase.client
      .from('notificaciones')
      .update({ leida: true })
      .eq('leida', false);
    if (error) throw new Error(error.message);
    this._noLeidas.set(0);
  }

  /** AF6 — eliminar un aviso (swipe/botón). RLS: solo los propios. */
  async eliminar(id: string, eraNoLeida: boolean): Promise<void> {
    const { error } = await this.supabase.client.from('notificaciones').delete().eq('id', id);
    if (error) throw new Error(error.message);
    if (eraNoLeida) this._noLeidas.update((n) => Math.max(0, n - 1));
  }

  /**
   * AM4 — realtime de avisos: cada INSERT en sgc.notificaciones del usuario actual
   * refresca el badge de no leídos y bombea `tick`/`lastTipo`. Un solo canal global
   * (idempotente): sirve a todas las pantallas vivas que observan `tick`. Se activa
   * tras el login (app.ts) y se mantiene mientras la sesión esté abierta.
   */
  private canal: { unsubscribe: () => Promise<unknown> } | null = null;
  // DH15 — `this.canal` se asignaba DESPUÉS del await a `auth.getUser()`: dos llamadas
  // casi simultáneas a `iniciarRealtime` (login + resume en primer plano, p. ej.) pasan
  // AMBAS el guard antes de que la primera termine, y las dos suscriben el MISMO canal
  // `notificaciones-app-<uid>` → "cannot add `postgres_changes` callbacks … after
  // `subscribe()`" (47 ocurrencias/11 dispositivos). `conectando` cierra la carrera
  // síncronamente, antes de cualquier await.
  private conectando = false;
  // DM-28 — contador de instancia: cada llamada a iniciarRealtime arma un canal con
  // nombre ÚNICO (no reutiliza `notificaciones-app-<uid>` pelado). El bug seguía
  // ocurriendo pese al guard `conectando` porque éste solo cierra la carrera DENTRO
  // del mismo tick; un detener→iniciar en sucesión (reanudar + cerrar/abrir sesión)
  // alcanzaba a disparar un 2º `subscribe()` sobre el MISMO nombre de canal antes de
  // que la baja del 1º terminara (`removeChannel` nunca se esperaba).
  private instancia = 0;
  async iniciarRealtime(): Promise<void> {
    if (this.conectando) return;
    this.conectando = true;
    try {
      const { data } = await this.supabase.client.auth.getUser();
      const uid = data.user?.id;
      if (!uid) return;
      // DM-28 — si ya había un canal armado (reanudar en primer plano mientras el
      // anterior seguía vivo), ciérralo y ESPERA la baja real antes de abrir otro.
      await this.detenerRealtime();
      // DM-28 — por si quedó un canal homónimo vivo que este servicio ya no rastrea
      // (p. ej. una instancia anterior de la pestaña/webview), bórralo del cliente de
      // Supabase antes de suscribir uno nuevo — `subscribe()` sobre un canal repetido
      // es justo lo que dispara "cannot add callbacks after subscribe()".
      for (const ch of this.supabase.client.getChannels()) {
        if (ch.topic.includes(`notificaciones-app-${uid}`)) {
          await this.supabase.client.removeChannel(ch);
        }
      }
      // CA1 — con sesión confirmada, refresca el estado operativo (activa/silenciada por
      // admin) que usa el gate de alarmas nativas. Best-effort, una vez por login.
      void this.refreshOperativas();
      const nombre = `notificaciones-app-${uid}-${++this.instancia}`;
      const channel = this.supabase.client
        .channel(nombre)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'sgc', table: 'notificaciones', filter: `usuario_id=eq.${uid}` },
          (payload: { new?: { tipo?: string } }) => {
            this._lastTipo.set(payload?.new?.tipo ?? null);
            this._tick.update((n) => n + 1);
            void this.refreshNoLeidas().catch(() => {});
            // AQ1 — con la app abierta, un aviso nuevo suena sutil (tipo WhatsApp).
            this.sound.chime();
          },
        )
        .subscribe();
      this.canal = { unsubscribe: () => this.supabase.client.removeChannel(channel) };
    } finally {
      this.conectando = false;
    }
  }
  /** DM-28 — ahora SÍ espera la baja real del canal antes de devolver el control. */
  async detenerRealtime(): Promise<void> {
    const c = this.canal;
    this.canal = null;
    if (c) await c.unsubscribe();
  }

  /** AF6 — "borrar todas": elimina todos los avisos del usuario (RLS acota a los suyos). */
  async eliminarTodas(): Promise<void> {
    const { error } = await this.supabase.client
      .from('notificaciones')
      .delete()
      .not('id', 'is', null); // RLS limita a usuario_id = auth.uid()
    if (error) throw new Error(error.message);
    this._noLeidas.set(0);
  }
}

/**
 * AF6 — traduce la `ruta` almacenada (a menudo una ruta WEB de SGC) a una ruta
 * válida de la app. Las notificaciones se generan compartidas con la web, así que
 * sus rutas apuntan al router web; sin traducir, el tap caía al fallback → home.
 * Reutilizable por el deep-link del tap push (AF7).
 */
export function notifAppRoute(n: {
  tipo: string;
  ruta: string | null;
  referencia_id?: string | null;
  referencia_tipo?: string | null;
}): string {
  const r = (n.ruta ?? '').trim();
  // BD2 — firma de recepción pendiente → bandeja canónica "Entregas por recibir"
  // (antes /transporte/por-firmar, ahora fusionada en por-confirmar).
  if (n.tipo === 'firma') return '/transporte/por-confirmar';
  // BR8 — "Conduce por confirmar" al encargado de patio (El flaco): el padre
  // (trg_conduce_por_confirmar) manda la ruta WEB '/inventario/conduces', que en la
  // app no existe; la recepción canónica vive en "Entregas por recibir". Así el
  // aviso de la campana aterriza donde el encargado confirma la entrega.
  if (n.tipo === 'conduce_por_confirmar') return '/transporte/por-confirmar';
  // BO10 — cartilla observada/revisada/nueva: el padre manda la ruta WEB
  // '/bitacora/cartillas/<id>'; en la app vive en /ingenieria/cartilla/<id>.
  if (n.tipo === 'cartilla_observada' || n.tipo === 'cartilla_revisada' || n.tipo === 'cartilla_nueva' || r.startsWith('/bitacora/cartillas')) {
    const cid = n.referencia_id || r.match(/([0-9a-fA-F-]{36})/)?.[1] || null;
    return cid ? `/ingenieria/cartilla/${cid}` : '/ingenieria/cartilla';
  }
  // BW1 — orden de trabajo creada/compartida → su ficha. La web manda la ruta
  // '/bitacora/orden-trabajo/<uuid>' (que en la app también existe), pero si viene
  // solo el referencia_id lo reconstruimos igual.
  if (n.tipo === 'orden_trabajo_creada' || n.tipo === 'orden_trabajo_compartida' || n.referencia_tipo === 'bitacora_orden' || r.startsWith('/bitacora/orden-trabajo/')) {
    const oid = n.referencia_id || r.match(/orden-trabajo\/([0-9a-fA-F-]{36})/)?.[1] || r.match(/([0-9a-fA-F-]{36})/)?.[1] || null;
    if (oid) return `/bitacora/orden-trabajo/${oid}`;
  }
  // AU1 — recordatorio al DESPACHANTE (tipo 'conduce_firma') → su bandeja de firma.
  // La web manda ruta '/transporte/por-firmar' (que en la app es la del RECEPTOR),
  // así que aquí se mapea por tipo a la bandeja correcta del despachante.
  if (n.tipo === 'conduce_firma') return '/transporte/conduces-por-firmar';
  // CK14 — "Nuevo trabajo asignado" al chofer (actividad/apoyo/conduce). El servidor
  // notifica con ruta '/transporte/mis-trabajos'; aterriza en "Mis trabajos" del chofer.
  // Se mapea por RUTA (no por tipo 'solicitud_movimiento', que también usa el flujo del
  // ingeniero) para no secuestrar otros avisos de solicitud de movimiento.
  if (r.startsWith('/transporte/mis-trabajos')) return '/transporte/mis-trabajos';
  // AQ1 — versión publicada → pantalla de actualización (deep-link del push de versión).
  if (n.tipo === 'version_publicada' || n.referencia_tipo === 'version' || r.startsWith('/actualizar')) {
    return '/actualizar';
  }
  // CP2 — "Te compartieron una conversación con Compa": el padre manda
  // '/asistente?compartida=<conversacion_id>' (el ID de la CONVERSACIÓN, no del
  // share — `notificar_usuarios` no conoce el id de `assistant_compartidas`). La
  // lista "Compartidas conmigo" resuelve el share real y salta a su detalle.
  if (n.tipo === 'compa_compartida' || r.includes('compartida=')) {
    const convId = r.match(/[?&]compartida=([0-9a-fA-F-]{36})/)?.[1] ?? n.referencia_id ?? null;
    return convId ? `/compa/compartidas?conversacion=${convId}` : '/compa/compartidas';
  }
  // DL4 (PROMPT 139) — recordatorio/recap de grupos de WhatsApp: deep-link a Compa
  // con la pregunta ya precargada (mismo patrón BQ10, por TIPO y no por ruta — el
  // padre aún no manda `ruta` para estos dos tipos nuevos).
  // DM-39 (ronda DM, PROMPT 141 F3) — Agente de Pendientes: el padre manda
  // `p_ruta: '/notas'` (ruta WEB genérica), pero la nota fija "Pendientes" es
  // `ambito='dev'` (gatea por esDesarrollador, no por es_tecnologia — ver BX1) y
  // vive en Dev Notes, no en la bandeja general de Notas (que ni siquiera la
  // mostraría). El padre aún no manda `referencia_id` de la nota; si lo hace en
  // una ronda futura, esto puede saltar directo a `/tecnologia/dev-notes/<id>`.
  if (n.tipo === 'agente_pendientes') return '/tecnologia/dev-notes';
  // ED15 — resumen diario (7:00 a. m.) de los agentes de Raykler (Flota + Inventario).
  if (n.tipo === 'agente_resumen' || n.tipo === 'resumen_raykler' || r.startsWith('/resumen-dia')) return '/resumen-dia';
  // ED4 — "Persona vetada": el servidor manda la ruta WEB `/proyectos/personal/vetados`;
  // en la app esa vista es la lista de personal (tarjeta "Personas vetadas en obra").
  if (r.startsWith('/proyectos/personal/vetados')) return '/proyectos/personal';
  // EB F5 — el Ingeniero/Guardián quedó bloqueado o necesita a una persona: el aviso (canal de
  // notificaciones existente; lo emite SGC, `tipo` que empieza por `agente_ingeniero`) abre la
  // vista de solo lectura de agentes.
  if (typeof n.tipo === 'string' && n.tipo.startsWith('agente_ingeniero')) return '/tecnologia/agentes';
  if (n.tipo === 'wa_recordatorio') {
    return `/compa?q=${encodeURIComponent('¿Qué me falta de los grupos?')}`;
  }
  if (n.tipo === 'wa_recap') {
    return `/compa?q=${encodeURIComponent('¿Qué se decidió ayer en mis grupos?')}`;
  }
  // BQ10 — "Compa ya puede ayudarte con esto": el padre guarda la ruta WEB
  // '/asistente?q=<pregunta>'. En la app el asistente vive en /compa; preservamos
  // la pregunta para precargarla en el composer (CompaPage lee ?q=).
  if (n.tipo === 'compa_capacidad_nueva' || r.startsWith('/asistente')) {
    const raw = r.match(/[?&]q=(.+)$/)?.[1];
    if (raw) {
      let q = raw;
      try { q = decodeURIComponent(raw); } catch { /* venía sin codificar */ }
      return `/compa?q=${encodeURIComponent(q)}`;
    }
    return '/compa';
  }
  // BV1 — "tienes permiso para registrar una echada del <fecha>" → pantalla Registrar
  // combustible con la fecha ya preseleccionada (?fecha=YYYY-MM-DD embebido en la ruta).
  if (n.tipo === 'combustible_permiso_retro') {
    const fecha = r.match(/[?&]fecha=(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
    return fecha ? `/transporte/combustible?fecha=${fecha}` : '/transporte/combustible';
  }
  // AQ6 — consumo anormal → detalle de LA echada (no la bandeja genérica de avisos).
  // El id viene en referencia_id o embebido en la ruta web (?echada=<uuid>).
  const echadaId =
    n.referencia_tipo === 'echada' && n.referencia_id
      ? n.referencia_id
      : r.match(/[?&]echada=([0-9a-fA-F-]{36})/)?.[1] ?? null;
  if (echadaId) return `/transporte/echada/${echadaId}`;
  // EM17 — rutas web de SGC con elemento exacto (reporte, conduce, pendientes de cierre): UN solo mapa en
  // core/util/ruta-pendiente.util.ts (lo reutiliza «Ir al pendiente» de Mi agente).
  if (r.startsWith('/admin/reportes') || r.startsWith('/soporte') || r.startsWith('/inventario/pendientes-cierre') || /^\/(inventario|flota)\/conduces?\//.test(r)) {
    const p = rutaPendienteDeWeb(r);
    if (p.ruta) return p.ruta;
  }
  if (!r) return '/home';
  // CD3 — "Cerramos tu uso de <placa> porque quedó abierto más de 24 h": el cron
  // sgc-cerrar-usos-huerfanos avisa con ruta web '/flota/mi-vehiculo'. En la app
  // aterriza en el hub de Transporte (en-uso/disponibles) para que el chofer lo
  // vuelva a abrir si lo sigue usando — no en la bandeja genérica de avisos.
  if (n.tipo === 'flota_uso_cerrado' || r.startsWith('/flota/mi-vehiculo')) return '/transporte';
  // Reporte semanal: web /flota/reporte-semanal → app /transporte/reporte-semanal.
  if (r.startsWith('/flota/reporte-semanal')) return '/transporte/reporte-semanal';
  // Resto de alertas de flota (consumo, mantenimiento, odómetro) → bandeja de avisos.
  if (r.startsWith('/flota')) return '/transporte/avisos';
  // Requisiciones/compras (web). AS6 — si la push trae el id de la requisición
  // (referencia_id o embebido en la ruta), aterriza en SU detalle; si no, en la
  // lista. El detalle valida acceso server-side (rol o solicitante).
  if (r.startsWith('/bitacora/solicitudes') || r.startsWith('/compras') || r.startsWith('/requisiciones')) {
    const reqId =
      (['requisicion', 'solicitud', 'material', 'solicitud_material'].includes(n.referencia_tipo ?? '') && n.referencia_id)
        ? n.referencia_id
        : r.match(/([0-9a-fA-F-]{36})/)?.[1] ?? null;
    return reqId ? `/solicitudes/requisicion/${reqId}` : '/solicitudes/mis';
  }
  // Rutas que ya coinciden con el router de la app. CP8 — reunion_invitacion/
  // reunion_minuta mandan '/reuniones/<id>' tal cual (mismo formato en la app).
  // CR1 — claude_borrador_crear manda '/borrador/<id>' tal cual (mismo formato).
  if (
    r.startsWith('/transporte') ||
    r.startsWith('/inventario') ||
    r.startsWith('/proyectos') ||
    r.startsWith('/bitacora') ||
    r.startsWith('/solicitudes') ||
    r.startsWith('/notas') ||
    r.startsWith('/tareas') ||
    r.startsWith('/mensajes') ||
    r.startsWith('/reuniones') ||
    r.startsWith('/borrador') ||
    // DF3 (PROMPT 129) — aviso de agente (aprobación pendiente / informe diario).
    r.startsWith('/tecnologia')
  ) {
    return r;
  }
  return '/home';
}
