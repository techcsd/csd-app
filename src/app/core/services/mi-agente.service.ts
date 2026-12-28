import { inject, Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { db, RecordatorioLocal } from '../db/app-db';
import { SupabaseService } from './supabase.service';
import { CatalogService } from '../sync/catalog.service';
import { SyncService, throwSyncError } from '../sync/sync.service';
import { CompaService } from './compa.service';
import { NetworkService } from './network.service';
import { I18nService } from '../i18n/i18n.service';
import { fechaLocalISO } from '../util/fecha';
import { AVISOS_CHANNEL_ID } from '../constants/notif';
import { interpretarFrase, FraseRecordatorio } from '../util/frase-recordatorio';
import {
  AgenteAjustes,
  AgentePanel,
  AgenteRecordatorio,
  MiEquipo,
  EquipoDetalle,
  normalizarEquipoDetalle,
  RepetirRegla,
  ajustesAServidor,
  normalizarEquipo,
  normalizarPanel,
} from '../models/mi-agente.model';

const CACHE_PANEL = 'agente_panel';

/** ¿El RPC/columna aún no existe en el servidor? (contrato 174 sin desplegar en ese entorno). */
export function esContratoAusente(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  const code = String(e?.code ?? '');
  const msg = String(e?.message ?? '');
  return code === 'PGRST202' || code === '42883' || code === '42P01' || /could not find the function|does not exist|schema cache/i.test(msg);
}

export interface PanelResultado {
  panel: AgentePanel | null;
  /** Falló la consulta (y no hay caché). */
  failed: boolean;
  /** El servidor todavía no tiene Mi agente (contrato 174 sin aplicar). */
  noDisponible: boolean;
  fromCache: boolean;
}

export interface EquipoDetalleResultado {
  detalle: EquipoDetalle | null;
  motivo: 'sin_senal' | 'no_disponible' | 'error' | null;
}

/** Resultado de «Recuérdame… / Pregúntale a…». */
export type FraseResultado =
  | { tipo: 'recordatorio'; recordatorio: AgenteRecordatorio }
  | { tipo: 'compa'; respuesta: string }
  | { tipo: 'en_cola' };

/**
 * EK1/EK4 — «Mi agente» (app). Todo lo que ESCRIBE pasa por el outbox con id de cliente
 * (idempotente, funciona sin señal); lo que LEE cae a caché. Recordatorios: además del aviso
 * del servidor se agenda una notificación local para que suene sin señal, y se cancela si se
 * marca hecho en otro dispositivo (al sincronizar el panel).
 */
@Injectable({ providedIn: 'root' })
export class MiAgenteService {
  private supabase = inject(SupabaseService);
  private sync = inject(SyncService);
  private catalog = inject(CatalogService);
  private compa = inject(CompaService);
  private red = inject(NetworkService);
  private i18n = inject(I18nService);

  private _pendientes = signal(0);
  /** Cuántas cosas requieren atención (recordatorios pendientes + entregas atrasadas). Badge del tile. */
  readonly pendientes = this._pendientes.asReadonly();

  constructor() {
    this.registrarHandlers();
  }

  // ── Lectura ─────────────────────────────────────────────────────────────────
  async panel(): Promise<PanelResultado> {
    let ausente = false;
    const r = await this.catalog.refreshDetailed<unknown>(CACHE_PANEL, async () => {
      const { data, error } = await this.supabase.client.rpc('agente_mi_panel');
      if (error) {
        if (esContratoAusente(error)) ausente = true;
        throw error;
      }
      return data;
    });
    if (ausente) return { panel: null, failed: false, noDisponible: true, fromCache: false };
    if (r.data == null) return { panel: null, failed: r.failed, noDisponible: false, fromCache: false };
    const miId = (await this.supabase.client.auth.getSession().catch(() => null))?.data.session?.user.id ?? null;
    const bruto = r.data as { agente?: { ajustes?: Record<string, unknown> } } | null;
    this.ajustesRaw = bruto?.agente?.ajustes ?? {};
    const panel = normalizarPanel(r.data, miId);
    void this.reconciliarLocales(panel.recordatorios);
    this._pendientes.set(
      panel.recordatorios.filter((x) => x.estado === 'pendiente' || x.estado === 'pospuesto').length +
        panel.entregables.filter((e) => e.estado === 'atrasado').length,
    );
    return { panel, failed: r.failed && !r.fromCache, noDisponible: false, fromCache: r.fromCache };
  }

  /** `agente_personal.ajustes` tal cual lo tiene el servidor (el merge es superficial: hay que reenviar silencio/canales completos). */
  private ajustesRaw: Record<string, unknown> = {};

  /** El panel no trae el texto del reporte (solo `pdf_path`): se lee la fila (RLS: solo las mías). */
  async contenidoInforme(id: string): Promise<string | null> {
    const { data, error } = await this.supabase.client.from('agente_informes_personales').select('contenido_md').eq('id', id).maybeSingle();
    if (error || !data) return null;
    return String((data as { contenido_md?: string }).contenido_md ?? '');
  }

  async equipo(): Promise<MiEquipo | null> {
    const { data, error } = await this.supabase.client.rpc('agente_mi_equipo');
    if (error) return null;
    return normalizarEquipo(data);
  }

  /** EN3 — qué tiene atrasado y para hoy una persona de mi equipo. Nunca devuelve «vacío» ante un fallo. */
  async equipoDetalle(usuarioId: string): Promise<EquipoDetalleResultado> {
    if (!this.red.online()) return { detalle: null, motivo: 'sin_senal' };
    const { data, error } = await this.supabase.client.rpc('agente_equipo_detalle', { p_usuario: usuarioId });
    if (error) return { detalle: null, motivo: esContratoAusente(error) ? 'no_disponible' : 'error' };
    if (!data) return { detalle: null, motivo: 'error' }; // fuera de mi equipo: nunca «no tiene nada»
    return { detalle: normalizarEquipoDetalle(data), motivo: null };
  }

  /** «Recordarle»: máximo una vez por persona y día (lo impone el servidor; aquí se recuerda sin señal). */
  yaRecordado(usuarioId: string): boolean {
    try {
      return localStorage.getItem(`csd.agente.recordado.${usuarioId}`) === fechaLocalISO();
    } catch {
      return false;
    }
  }

  async recordarle(usuarioId: string, pregunta: string): Promise<void> {
    if (this.yaRecordado(usuarioId)) return;
    const hoy = fechaLocalISO();
    await this.sync.enqueue({
      id: `agente-recordarle-${usuarioId}-${hoy}`,
      tipo_op: 'agente_solicitud_crear',
      capturado_en: new Date().toISOString(),
      payload: { para: usuarioId, pregunta },
      resumen: { titulo: 'Recordatorio a tu equipo', detalle: pregunta },
    });
    try {
      localStorage.setItem(`csd.agente.recordado.${usuarioId}`, hoy);
    } catch {
      /* sin almacenamiento: el id de la cola ya evita duplicar en el mismo envío */
    }
  }

  /** Como `conversacionMia`, pero recuerda el id para poder armar rutas sin señal. */
  private async conversacionCacheada(): Promise<string | null> {
    const clave = 'csd.agente.conversacion';
    const id = await this.conversacionMia();
    try {
      if (id) localStorage.setItem(clave, id);
      return id ?? localStorage.getItem(clave);
    } catch {
      return id;
    }
  }

  /** id de la conversación fija «Mi agente» (la crea si no existe). null = el servidor aún no la tiene. */
  async conversacionMia(): Promise<string | null> {
    try {
      const { data, error } = await this.supabase.client.rpc('agente_conversacion_mia');
      if (error || !data) return null;
      return typeof data === 'string' ? data : ((data as { id?: string }).id ?? null);
    } catch {
      return null;
    }
  }

  // ── Recordatorios ───────────────────────────────────────────────────────────
  async crearRecordatorio(input: { texto: string; cuando: Date; repetir?: RepetirRegla | null }): Promise<AgenteRecordatorio> {
    const id = globalThis.crypto.randomUUID();
    const cuandoIso = input.cuando.toISOString();
    const local: RecordatorioLocal = { id, texto: input.texto, cuando: cuandoIso, estado: 'pendiente', notif_id: null, sincronizado: false };
    await this.guardarLocal(local);
    await this.agendarLocal(local);
    await this.sync.enqueue({
      id: `agente-rec-${id}`,
      tipo_op: 'agente_recordatorio_crear',
      capturado_en: new Date().toISOString(),
      payload: { id, texto: input.texto, cuando: cuandoIso, repetir: input.repetir ?? null },
      resumen: { titulo: 'Recordatorio', detalle: input.texto },
    });
    return { id, texto: input.texto, cuando: cuandoIso, repetir: input.repetir ?? null, origen: 'usuario', estado: 'pendiente', local: true };
  }

  async marcarHecho(id: string): Promise<void> {
    await this.cancelarLocal(id, 'hecho');
    await this.sync.enqueue({
      id: `agente-rec-hecho-${id}`,
      tipo_op: 'agente_recordatorio_hecho',
      capturado_en: new Date().toISOString(),
      payload: { id },
      resumen: { titulo: 'Recordatorio hecho' },
    });
  }

  async posponer(id: string, minutos: number, textoActual: string): Promise<void> {
    const cuando = new Date(Date.now() + minutos * 60_000);
    await this.cancelarLocal(id, 'pendiente');
    const previo = await db.recordatorios_locales.get(id).catch(() => undefined);
    const local: RecordatorioLocal = { id, texto: textoActual, cuando: cuando.toISOString(), estado: 'pendiente', notif_id: null, sincronizado: false, server_id: previo?.server_id ?? null };
    await this.guardarLocal(local);
    await this.agendarLocal(local);
    await this.sync.enqueue({
      id: `agente-rec-pospuesto-${id}-${cuando.getTime()}`,
      tipo_op: 'agente_recordatorio_posponer',
      capturado_en: new Date().toISOString(),
      payload: { id, minutos: Math.max(1, Math.round(minutos)) },
      resumen: { titulo: 'Recordatorio pospuesto' },
    });
  }

  // ── Entregables ─────────────────────────────────────────────────────────────
  /** «Ya lo entregué» — evidencia opcional (foto/archivo), por outbox. */
  async entregaManual(entregaId: string, evidencia?: Blob): Promise<void> {
    // No existe un bucket propio de Mi agente: la evidencia va a `sgc-mensajes` bajo la carpeta de MI conversación
    // con el agente (la policy exige ser participante de la carpeta[1]). Sin esa conversación → solo la nota.
    const conv = evidencia ? await this.conversacionCacheada() : null;
    const fotos =
      evidencia && conv
        ? [{ id: globalThis.crypto.randomUUID(), bucket: 'sgc-mensajes', path: `${conv}/entregas/${entregaId}-${Date.now()}.jpg`, slot: 'evidencia', blob: evidencia }]
        : undefined;
    await this.sync.enqueue({
      id: `agente-entrega-${entregaId}`,
      tipo_op: 'agente_entrega_manual',
      capturado_en: new Date().toISOString(),
      payload: { entrega_id: entregaId },
      fotos,
      resumen: { titulo: 'Entrega marcada' },
    });
  }

  // ── Preguntas entre agentes ─────────────────────────────────────────────────
  async responderSolicitud(id: string, respuesta: string): Promise<void> {
    await this.sync.enqueue({
      id: `agente-sol-resp-${id}`,
      tipo_op: 'agente_solicitud_responder',
      capturado_en: new Date().toISOString(),
      payload: { id, respuesta },
      resumen: { titulo: 'Respuesta a una pregunta' },
    });
  }

  // ── Ajustes ─────────────────────────────────────────────────────────────────
  async guardarAjustes(a: Partial<AgenteAjustes>): Promise<boolean> {
    const { error } = await this.supabase.client.rpc('agente_ajustes_guardar', {
      p_ajustes: ajustesAServidor(a, this.ajustesRaw),
      p_pausado: a.pausado ?? null,
    });
    if (!error) this.ajustesRaw = { ...this.ajustesRaw, ...ajustesAServidor(a, this.ajustesRaw) };
    return !error;
  }

  // ── «Recuérdame… / Pregúntale a…» ───────────────────────────────────────────
  /**
   * Una frase libre (texto o voz transcrita). 1) «Recuérdame…» entendible localmente → recordatorio
   * inmediato (suena sin señal). 2) Si no, con señal → Compa (`crear_recordatorio` / `preguntar_a_agente`).
   * 3) Sin señal → queda en la outbox y Compa la procesa al volver la conexión.
   */
  async frase(texto: string): Promise<FraseResultado> {
    const limpio = texto.trim();
    const esPregunta = /^\s*(preg[uú]ntale|pregunta(le)?)\b/i.test(limpio);
    if (!esPregunta) {
      const p: FraseRecordatorio | null = interpretarFrase(limpio);
      if (p) {
        const recordatorio = await this.crearRecordatorio({ texto: p.texto, cuando: p.cuando, repetir: p.repetir });
        return { tipo: 'recordatorio', recordatorio };
      }
    }
    if (this.red.online()) {
      const r = await this.compa.enviar(limpio, null);
      return { tipo: 'compa', respuesta: r.respuesta };
    }
    const id = globalThis.crypto.randomUUID();
    await this.sync.enqueue({
      id: `agente-frase-${id}`,
      tipo_op: 'agente_frase',
      capturado_en: new Date().toISOString(),
      payload: { texto: limpio },
      resumen: { titulo: 'Mensaje a Mi agente', detalle: limpio },
    });
    return { tipo: 'en_cola' };
  }

  // ── Reportes (EK4) ──────────────────────────────────────────────────────────
  /** Pide a la edge `agente-personal` ({modo:'pdf_url', informe_id}) una URL firmada de 5 min del PDF y lo comparte (hoja nativa / descarga en PWA). */
  async compartirInformePdf(informeId: string, titulo: string): Promise<boolean> {
    try {
      const { data: res, error } = await this.supabase.client.functions.invoke('agente-personal', { body: { modo: 'pdf_url', informe_id: informeId } });
      const urlFirmada = (res as { url?: string } | null)?.url;
      if (error || !urlFirmada) return false;
      const resp = await fetch(urlFirmada);
      if (!resp.ok) return false;
      const data = await resp.blob();
      const filename = `${titulo.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'reporte'}.pdf`;
      if (Capacitor.isNativePlatform()) {
        const buf = new Uint8Array(await data.arrayBuffer());
        let bin = '';
        for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        const w = await Filesystem.writeFile({ path: filename, data: btoa(bin), directory: Directory.Cache });
        await Share.share({ title: titulo, url: w.uri, dialogTitle: this.i18n.t('Compartir reporte') });
        return true;
      }
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return true;
    } catch {
      return false; // cancelar la hoja de compartir también cae aquí: no es un error para la persona
    }
  }

  // ── Notificaciones locales de respaldo ──────────────────────────────────────
  /** id numérico estable (31 bits) a partir del uuid; rango propio para no chocar con otras locales. */
  static idNotif(uuid: string): number {
    let h = 7;
    for (let i = 0; i < uuid.length; i++) h = (h * 31 + uuid.charCodeAt(i)) | 0;
    return 7_000_000 + (Math.abs(h) % 1_000_000);
  }

  private async guardarLocal(r: RecordatorioLocal): Promise<void> {
    try {
      await db.recordatorios_locales.put(r);
    } catch {
      /* IndexedDB roto (DU2d): el aviso del servidor sigue funcionando. */
    }
  }

  private async agendarLocal(r: RecordatorioLocal): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const at = new Date(r.cuando).getTime();
    if (!(at > Date.now())) return;
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return;
      const notifId = MiAgenteService.idNotif(r.id);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            channelId: AVISOS_CHANNEL_ID,
            title: this.i18n.t('Recordatorio'),
            body: r.texto,
            schedule: { at: new Date(at), allowWhileIdle: true },
            extra: { tipo: 'agente_recordatorio', referencia_id: r.id, ruta: '/mi-agente' },
          },
        ],
      });
      await this.guardarLocal({ ...r, notif_id: notifId });
    } catch {
      /* sin permiso/plugin: solo queda el aviso del servidor */
    }
  }

  private async cancelarLocal(id: string, estado: RecordatorioLocal['estado']): Promise<void> {
    try {
      const fila = await db.recordatorios_locales.get(id);
      if (fila?.notif_id != null && Capacitor.isNativePlatform()) {
        await LocalNotifications.cancel({ notifications: [{ id: fila.notif_id }] });
      }
      if (fila) await db.recordatorios_locales.put({ ...fila, estado, notif_id: null });
    } catch {
      /* best-effort */
    }
  }

  /**
   * Al sincronizar el panel: agenda lo pendiente que falte y CANCELA lo que ya no está
   * pendiente (p. ej. se marcó «Hecho» en otro dispositivo o en el SGC web).
   */
  async reconciliarLocales(remotos: AgenteRecordatorio[]): Promise<void> {
    try {
      const vigentes = new Map(remotos.filter((r) => r.estado === 'pendiente' || r.estado === 'pospuesto').map((r) => [r.id, r]));
      const guardados = await db.recordatorios_locales.toArray();
      for (const g of guardados) {
        const sigueVigente = vigentes.has(g.server_id ?? g.id);
        // Creado en este teléfono y aún sin sincronizar: se respeta.
        if (!sigueVigente && g.sincronizado && g.notif_id != null) await this.cancelarLocal(g.id, 'hecho');
      }
      for (const r of vigentes.values()) {
        // La fila local puede tener id de cliente (server_id = el del servidor) o, si aún no
        // terminó de sincronizar, coincidir solo por texto + hora.
        const previo =
          guardados.find((g) => (g.server_id ?? g.id) === r.id) ??
          guardados.find((g) => !g.sincronizado && g.texto === r.texto && g.cuando === r.cuando);
        const nuevo: RecordatorioLocal = {
          id: previo?.id ?? r.id,
          server_id: r.id,
          texto: r.texto,
          cuando: r.cuando,
          estado: 'pendiente',
          notif_id: previo && previo.cuando === r.cuando ? previo.notif_id : null,
          sincronizado: true,
        };
        await this.guardarLocal(nuevo);
        if (nuevo.notif_id == null) await this.agendarLocal(nuevo);
      }
    } catch {
      /* best-effort */
    }
  }

  /** Id del recordatorio en el servidor: el local guarda `server_id` tras sincronizar la creación. */
  private async idServidor(id: string): Promise<string> {
    const fila = await db.recordatorios_locales.get(id).catch(() => undefined);
    return fila?.server_id ?? id;
  }

  // ── Handlers de outbox ──────────────────────────────────────────────────────
  private registrarHandlers(): void {
    this.sync.register('agente_recordatorio_crear', async (payload) => {
      // El servidor NO acepta id de cliente (devuelve el suyo): se guarda en la fila local como `server_id`.
      const { data, error } = await this.supabase.client.rpc('agente_recordatorio_crear', {
        p_texto: payload['texto'],
        p_cuando: payload['cuando'],
        p_repetir: payload['repetir'] ?? null,
        p_origen: 'usuario',
      });
      if (error) throwSyncError(error);
      const id = String(payload['id']);
      const fila = await db.recordatorios_locales.get(id).catch(() => undefined);
      if (fila) await db.recordatorios_locales.put({ ...fila, sincronizado: true, server_id: typeof data === 'string' ? data : null }).catch(() => undefined);
    });
    this.sync.register('agente_recordatorio_hecho', async (payload) => {
      const { error } = await this.supabase.client.rpc('agente_recordatorio_hecho', { p_id: await this.idServidor(String(payload['id'])) });
      if (error) throwSyncError(error);
    });
    this.sync.register('agente_recordatorio_posponer', async (payload) => {
      const { error } = await this.supabase.client.rpc('agente_recordatorio_posponer', {
        p_id: await this.idServidor(String(payload['id'])),
        p_minutos: payload['minutos'] ?? 60,
      });
      if (error) throwSyncError(error);
    });
    this.sync.register('agente_entrega_manual', async (payload, photoPaths) => {
      const evidencia = photoPaths['evidencia'];
      const { error } = await this.supabase.client.rpc('agente_entrega_marcar_manual', {
        p_id: payload['entrega_id'],
        p_nota: evidencia ? `Evidencia: ${evidencia}` : null,
      });
      if (error) throwSyncError(error);
    });
    this.sync.register('agente_solicitud_responder', async (payload) => {
      const { error } = await this.supabase.client.rpc('agente_solicitud_responder', { p_id: payload['id'], p_respuesta: payload['respuesta'] });
      if (error) throwSyncError(error);
    });
    this.sync.register('agente_solicitud_crear', async (payload) => {
      const { error } = await this.supabase.client.rpc('agente_solicitud_crear', {
        p_para: payload['para'],
        p_pregunta: payload['pregunta'],
        p_contexto: { origen: 'recordatorio_equipo' },
      });
      // Otro jefe ya le recordó hoy: no es un fallo que la persona deba corregir.
      if (error && !/ya se le record/i.test(error.message ?? '')) throwSyncError(error);
    });
    this.sync.register('agente_frase', async (payload) => {
      const r = await this.compa.enviar(String(payload['texto'] ?? ''), null);
      // Compa devuelve una respuesta sintética amable ante fallo; no hay forma de distinguirlo aquí
      // sin romper el contrato, así que se da por enviada (la respuesta queda en Compa/«Mi agente»).
      void r;
    });
  }
}
