import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { CatalogService } from '../sync/catalog.service';
import { throwSyncError, SyncService } from '../sync/sync.service';
import { evaluarRespuestaNotificar, ResultadoNotificar } from '../util/notificar-resultado';
import { db } from '../db/app-db';
import { Proyecto } from '../models/bitacora.model';
import { MiOrdenCompra, RequisicionAvanceItem, RequisicionBandeja, RequisicionCobertura, RequisicionDetalle, RequisicionEdicion, RequisicionEditar, Solicitud, Urgencia } from '../models/inventario.model';

import { I18nService } from '../i18n/i18n.service';
import { LocalStore } from './local-store.service';
import { paramFaltante } from '../util/requisicion-modo';
/** AS7 — filtros de la bandeja de requisiciones. */
export interface RequisicionFiltros {
  estado?: string | null;
  proyectoId?: string | null;
  urgencia?: string | null;
  busqueda?: string | null;
  limite?: number;
}

const CAT_PROYECTOS = 'proyectos';
const CAT_SOLICITUDES = 'mis_solicitudes';
const CAT_MIS_ORDENES = 'mis_ordenes_compra';

export interface SolicitudCaptura {
  proyectoId: string;
  /** CT4/CT7 — para pintar la fila optimista "Enviando…" sin esperar al servidor. */
  proyectoNombre?: string | null;
  urgencia: Urgencia;
  notas: string | null;
  // BO8 — fecha en que se NECESITA el material (YYYY-MM-DD local, opcional). Es DATO
  // de negocio: se congela al capturar; el sync NO la toca (≠ capturado_en).
  fechaNecesidad?: string | null;
  // BM5 — cantidad SIEMPRE en unidad base; unidad_capturada/factor_aplicado = traza del empaque.
  items: {
    articulo_id: string | null;
    descripcion: string;
    cantidad: number;
    unidad: string;
    unidad_capturada?: string | null;
    factor_aplicado?: number;
  }[];
}

/**
 * Material requests from the field. Enqueued offline; committed via
 * sgc.crear_solicitud_app so the request lands in SGC's Solicitudes module
 * (approver sees it) exactly as a web-created one.
 */
@Injectable({ providedIn: 'root' })
export class SolicitudesService {
  private i18n = inject(I18nService);
  private supabase = inject(SupabaseService);
  private catalog = inject(CatalogService);
  private sync = inject(SyncService);
  private local = inject(LocalStore);

  constructor() {
    this.registerHandler();
  }

  async getProyectos(): Promise<Proyecto[]> {
    const data = await this.catalog.refresh<Proyecto[]>(CAT_PROYECTOS, async () => {
      // QA-17: el SELECT directo sobre `proyectos` devolvía [] a usuarios de compras
      // (la RLS no admite ese módulo). Vía RPC security-definer que sí los incluye.
      const { data, error } = await this.supabase.client.rpc('proyectos_pickables');
      if (error) throw new Error(error.message);
      return (data as Proyecto[]) ?? [];
    });
    return data ?? [];
  }

  /** RLS scopes to the requester's own rows for non-inventario users. */
  async misSolicitudes(): Promise<Solicitud[]> {
    const data = await this.catalog.refresh<Solicitud[]>(CAT_SOLICITUDES, async () => {
      const { data, error } = await this.supabase.client
        .from('solicitudes_material')
        .select('id, estado, urgencia, notas, created_at, cerrada_en, folio, fecha_necesidad, proyecto:proyectos(nombre), items:solicitud_material_items(descripcion, cantidad, unidad)')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return (data as unknown as Solicitud[]) ?? [];
    });
    return data ?? [];
  }

  /**
   * CT4/CT7 — "Mis requisiciones" real: antepone las requisiciones que están
   * en el outbox local (aún no confirmadas por el servidor) como filas
   * "Enviando…"/"Con problema", para que el chofer/ingeniero vea de inmediato
   * que SÍ se guardó, en vez de confiar en que el próximo refresco del servidor
   * la muestre. Una vez el servidor la confirma, la op sale del outbox y la fila
   * local desaparece sola (la real ya viene en `misSolicitudes()`).
   */
  async misSolicitudesConPendientes(): Promise<Solicitud[]> {
    const servidor = await this.misSolicitudes();
    const serverIds = new Set(servidor.map((s) => s.id));
    const ops = (await db.outbox.where('estado').anyOf('pending', 'syncing', 'error').toArray()).filter(
      (o) => o.tipo_op === 'solicitud' && !serverIds.has(o.id),
    );
    if (!ops.length) return servidor;
    const locales: Solicitud[] = ops
      .sort((a, b) => b.created_local - a.created_local)
      .map((op) => {
        const p = op.payload as Record<string, unknown>;
        const items = (p['items'] as Array<{ descripcion: string; cantidad: number; unidad: string }>) ?? [];
        return {
          id: op.id,
          estado: 'pendiente',
          urgencia: (p['urgencia'] as string) ?? 'normal',
          notas: (p['notas'] as string | null) ?? null,
          created_at: new Date(op.created_local).toISOString(),
          fecha_necesidad: (p['fecha_necesidad'] as string | null) ?? null,
          proyecto: p['proyecto_nombre'] ? { nombre: p['proyecto_nombre'] as string } : null,
          items: items.map((it) => ({ descripcion: it.descripcion, cantidad: it.cantidad, unidad: it.unidad })),
          local: op.estado === 'error' ? 'error' : 'enviando',
        } satisfies Solicitud;
      });
    return [...locales, ...servidor];
  }

  /** CT4 — firma estable de los renglones (orden-independiente) para comparar
   *  dos requisiciones sin depender de articulo_id (el servidor no lo devuelve). */
  private firmaItems(items: Array<{ descripcion: string | null; cantidad: number; unidad: string | null }>): string {
    return items
      .map((it) => `${(it.descripcion ?? '').trim().toLowerCase()}|${it.cantidad}|${(it.unidad ?? '').trim().toLowerCase()}`)
      .sort()
      .join(';');
  }

  /**
   * CT4 — ¿ya se envió una requisición casi igual (misma obra + mismos renglones)
   * en las últimas 24h? Compara contra lo que YA está en el outbox (aún sin
   * confirmar) y contra el caché de `misSolicitudes()` (confirmadas recientes).
   * Nunca bloquea: es un aviso antes de enviar, no una validación dura.
   */
  async duplicadoReciente(
    proyectoId: string,
    proyectoNombre: string | null,
    items: Array<{ descripcion: string; cantidad: number; unidad: string }>,
  ): Promise<{ id: string; folio: number | null; minutos: number; local: boolean } | null> {
    const firma = this.firmaItems(items);
    const ahora = Date.now();
    const VENTANA_MS = 24 * 60 * 60 * 1000;

    const ops = (await db.outbox.where('estado').anyOf('pending', 'syncing', 'error').toArray()).filter(
      (o) => o.tipo_op === 'solicitud',
    );
    for (const op of ops) {
      const p = op.payload as Record<string, unknown>;
      if (p['proyecto_id'] !== proyectoId) continue;
      if (ahora - op.created_local > VENTANA_MS) continue;
      const opItems = (p['items'] as Array<{ descripcion: string; cantidad: number; unidad: string }>) ?? [];
      if (this.firmaItems(opItems) !== firma) continue;
      return { id: op.id, folio: null, minutos: Math.round((ahora - op.created_local) / 60000), local: true };
    }

    const obraNombre = (proyectoNombre ?? '').trim().toLowerCase();
    try {
      const servidor = await this.misSolicitudes();
      for (const s of servidor) {
        if (!s.items) continue;
        // El server no manda proyecto_id en esta lista — compara por nombre de obra.
        if (obraNombre && (s.proyecto?.nombre ?? '').trim().toLowerCase() !== obraNombre) continue;
        const creado = Date.parse(s.created_at);
        if (!Number.isFinite(creado) || ahora - creado > VENTANA_MS) continue;
        if (this.firmaItems(s.items) !== firma) continue;
        return { id: s.id, folio: s.folio ?? null, minutos: Math.round((ahora - creado) / 60000), local: false };
      }
    } catch {
      /* best-effort: el aviso de duplicado nunca debe bloquear el envío */
    }
    return null;
  }

  /**
   * AY3 (follow-up) — estado de las órdenes de compra nacidas de MIS requisiciones
   * (RPC scoped a solicitante_id). Cache-then-network (offline-safe): si no hay señal
   * usa lo cacheado. Se usa en "Mis requisiciones" para mostrar el avance de la orden.
   */
  async misOrdenesDeCompra(): Promise<MiOrdenCompra[]> {
    const data = await this.catalog.refresh<MiOrdenCompra[]>(CAT_MIS_ORDENES, async () => {
      const { data, error } = await this.supabase.client.rpc('mis_ordenes_de_compra');
      if (error) throw new Error(error.message);
      return (data as MiOrdenCompra[]) ?? [];
    });
    return data ?? [];
  }

  // ── AS7 — Bandeja de requisiciones (todas, por rol) ─────────────────────────
  /** ¿El usuario puede ver TODAS las requisiciones? (gate server-side). */
  async puedeVerTodas(): Promise<boolean> {
    try {
      const { data, error } = await this.supabase.client.rpc('puede_ver_todas_requisiciones');
      if (error) return false;
      return !!data;
    } catch {
      return false;
    }
  }

  /** Listado filtrable de todas las requisiciones visibles. Online (best-effort). */
  async bandeja(filtros: RequisicionFiltros = {}): Promise<RequisicionBandeja[]> {
    const { data, error } = await this.supabase.client.rpc('requisiciones_bandeja', {
      p_estado: filtros.estado ?? null,
      p_proyecto_id: filtros.proyectoId ?? null,
      p_urgencia: filtros.urgencia ?? null,
      p_busqueda: filtros.busqueda ?? null,
      p_limite: filtros.limite ?? 100,
    });
    if (error) throw new Error(error.message);
    return (data as RequisicionBandeja[]) ?? [];
  }

  /** BC1 — Detalle completo de una requisición (por rol o por su solicitante).
   *  Cache-then-network: offline devuelve la última versión sincronizada (marcada
   *  en la UI vía `detalleFetchedAt`). */
  async detalle(id: string): Promise<RequisicionDetalle | null> {
    const data = await this.catalog.refresh<RequisicionDetalle | null>(`req_detalle:${id}`, async () => {
      const { data, error } = await this.supabase.client.rpc('requisicion_detalle', { p_id: id });
      if (error) throw new Error(error.message);
      return (data as RequisicionDetalle) ?? null;
    });
    return data ?? null;
  }

  /** CX3.5 — como `detalle`, pero DISTINGUE "vacío" de "falló" (patrón BL2): la
   *  vista rápida de despacho necesita saber si mostrar un error con reintento o
   *  si de verdad la requisición no tiene datos. Comparte la misma clave de caché
   *  que `detalle`, así que abre sin red si ya se consultó antes (p. ej. desde
   *  "Mis requisiciones"). */
  async detalleDetallado(id: string): Promise<{ data: RequisicionDetalle | null; failed: boolean; fromCache: boolean; error?: unknown }> {
    return this.catalog.refreshDetailed<RequisicionDetalle | null>(`req_detalle:${id}`, async () => {
      const { data, error } = await this.supabase.client.rpc('requisicion_detalle', { p_id: id });
      // Conserva el `code` (42501 = sin permiso) para que la pantalla distinga «no tienes permiso» de «sin conexión».
      if (error) throw Object.assign(new Error(error.message), { code: (error as { code?: string }).code });
      return (data as RequisicionDetalle) ?? null;
    });
  }

  /** BC1 — ¿cuándo se cargó por última vez el detalle cacheado? (null = nunca). */
  async detalleFetchedAt(id: string): Promise<number | null> {
    return this.catalog.fetchedAt(`req_detalle:${id}`);
  }

  /** BA6 — avance de despachos renglón por renglón (solicitado/despachado/pendiente). */
  async avance(id: string): Promise<RequisicionAvanceItem[]> {
    const data = await this.catalog.refresh<RequisicionAvanceItem[]>(`req_avance:${id}`, async () => {
      const { data, error } = await this.supabase.client.rpc('requisicion_avance', { p_solicitud_id: id });
      if (error) throw new Error(error.message);
      return (data as RequisicionAvanceItem[]) ?? [];
    });
    return data ?? [];
  }

  /** BB10 — historial de ediciones del autor sobre su requisición. */
  async ediciones(id: string): Promise<RequisicionEdicion[]> {
    const data = await this.catalog.refresh<RequisicionEdicion[]>(`req_ediciones:${id}`, async () => {
      const { data, error } = await this.supabase.client.rpc('requisicion_ediciones', { p_solicitud_id: id });
      if (error) throw new Error(error.message);
      return (data as RequisicionEdicion[]) ?? [];
    });
    return data ?? [];
  }

  /** BA6 — ¿el usuario puede gestionar (cancelar/cerrar) esta requisición? */
  async puedeGestionar(id: string): Promise<boolean> {
    try {
      const { data, error } = await this.supabase.client.rpc('puede_gestionar_requisicion', { p_solicitud_id: id });
      if (error) return false;
      return !!data;
    } catch {
      return false;
    }
  }

  /** CO4 — permiso explícito (por usuario) para aprobar/rechazar su PROPIA
   *  requisición (regla BH1: nadie se aprueba lo suyo, salvo este permiso puntual
   *  otorgado a mano, p. ej. Raykler). Capability-safe: si el RPC aún no existe en
   *  el entorno, degrada a false (sin romper la regla de siempre). */
  async puedeAutoaprobar(): Promise<boolean> {
    try {
      const { data, error } = await this.supabase.client.rpc('puede_autoaprobar_requisicion');
      if (error) return false;
      return !!data;
    } catch {
      return false;
    }
  }

  /** BB10/BF6 — edita una requisición PENDIENTE o RECHAZADA (solo el autor/admin).
   *  Online (no outbox: es una corrección puntual que necesita eco inmediato del
   *  servidor). BF6: al editar una RECHAZADA, el server la reenvía (vuelve a
   *  'pendiente' a la misma bandeja, v2) — se devuelve `reenviada` para el aviso. */
  async editar(input: RequisicionEditar): Promise<{ reenviada: boolean; version: number | null }> {
    const { data, error } = await this.supabase.client.rpc('editar_requisicion', {
      p_solicitud_id: input.id,
      p_urgencia: input.urgencia ?? null,
      p_notas: input.notas ?? null,
      p_items: input.items ?? null,
      p_proyecto_id: input.proyectoId ?? null,
    });
    if (error) throw new Error(error.message);
    await this.invalidarCache(input.id);
    const res = (data ?? {}) as { reenviada?: boolean; version?: number };
    return { reenviada: !!res.reenviada, version: res.version ?? null };
  }

  /** DT3 — cambia el artículo de un renglón ya aprobado (solo si no tiene despacho). Online. */
  async reemplazarArticuloRenglon(
    itemId: string,
    articuloId: string,
    motivo: string | null,
    requisicionId: string,
  ): Promise<{ cambiado: boolean; compraYaAvanzo: boolean }> {
    const { data, error } = await this.supabase.client.rpc('reemplazar_articulo_renglon_requisicion', {
      p_item_id: itemId,
      p_articulo_id: articuloId,
      p_motivo: motivo,
    });
    if (error) throw new Error(error.message);
    await this.invalidarCache(requisicionId);
    const res = (data ?? {}) as { cambiado?: boolean; compra_ya_avanzo?: boolean };
    return { cambiado: !!res.cambiado, compraYaAvanzo: !!res.compra_ya_avanzo };
  }

  /** BA6 — cancela una requisición con motivo obligatorio (rol con permiso). Online. */
  async cancelar(id: string, motivo: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('requisicion_cancelar', {
      p_solicitud_id: id,
      p_motivo: motivo,
    });
    if (error) throw new Error(error.message);
    await this.invalidarCache(id);
  }

  /** BC1 — fuerza re-consulta del detalle/avance/ediciones (pull-to-refresh). */
  async invalidarCache(id: string): Promise<void> {
    await Promise.all([
      this.catalog.invalidate(`req_detalle:${id}`),
      this.catalog.invalidate(`req_avance:${id}`),
      this.catalog.invalidate(`req_ediciones:${id}`),
      this.catalog.invalidate(CAT_SOLICITUDES),
    ]);
  }

  /**
   * AS7 — aprueba una requisición: despacha lo disponible del almacén elegido y el
   * faltante genera una solicitud de compra (lógica server-side de `aprobar_requisicion`,
   * la misma de la web). Online (mueve stock; no va por outbox a propósito).
   */
  async aprobarRequisicion(input: {
    id: string;
    /** ED18 — null SOLO si todos los renglones van en modo 'comprar' (el servidor lo exige). */
    bodegaId: string | null;
    fecha: string;
    responsable?: string | null;
    observaciones?: string | null;
    items: { articulo_id: string | null; descripcion: string; cantidad: number; unidad: string | null; talla: string | null; modo?: 'comprar' }[];
    /** EB-09 — ubicación de ORIGEN del conduce que genera (solo si el almacén tiene >1). */
    ubicacionOrigenId?: string | null;
    /** EF4 — false = el faltante NO se envía a compra (queda pendiente). Solo viaja si es false (164-F1; default true en servidor). */
    faltanteACompra?: boolean;
  }): Promise<{ errorUbicacion: string | null; ubicacionPendiente: boolean }> {
    const { data, error } = await this.supabase.client.rpc('aprobar_requisicion', {
      ...paramFaltante(input.faltanteACompra ?? true),
      p_solicitud_id: input.id,
      p_bodega_id: input.bodegaId,
      p_fecha: input.fecha,
      p_responsable: input.responsable ?? null,
      p_observaciones: input.observaciones ?? null,
      p_items: input.items,
    });
    if (error) throw new Error(error.message);
    // EB-09 — `aprobar_requisicion` devuelve el id de la salida (uuid; null si no despachó nada). La ubicación se
    // fija DESPUÉS con `conduce_fijar_ubicacion_origen` (así lo hace la web). Si esto falla la aprobación YA ocurrió:
    // no se lanza (no es «no se pudo aprobar»); se devuelve el motivo para avisar con claridad.
    const salidaId = typeof data === 'string' ? data : null;
    if (!input.ubicacionOrigenId) return { errorUbicacion: null, ubicacionPendiente: false };
    // Sin salida (la requisición quedó «Por despachar»: el conduce se crea después, al despachar) la ubicación elegida
    // aquí NO se puede fijar. Se avisa en vez de descartarla en silencio; se elige de nuevo en el conduce de despacho.
    if (!salidaId) {
      // La aprobación no crea la salida: se recuerda en ESTE dispositivo (almacén + ubicación) para precargarla en el
      // conduce de despacho. Otro dispositivo/usuario no la ve: allí se elige de nuevo (necesitaría una columna en SGC).
      if (input.bodegaId) await this.guardarUbicacionDespacho(input.id, input.bodegaId, input.ubicacionOrigenId).catch(() => undefined);
      return { errorUbicacion: null, ubicacionPendiente: true };
    }
    const { error: eU } = await this.supabase.client.rpc('conduce_fijar_ubicacion_origen', {
      p_salida_id: salidaId,
      p_ubicacion_id: input.ubicacionOrigenId,
    });
    return { errorUbicacion: eU ? eU.message : null, ubicacionPendiente: false };
  }

  private claveUbicacionDespacho(id: string): string {
    return `req_ubic:${id}`;
  }

  /** Recuerda el almacén + ubicación elegidos al aprobar, para precargarlos al despachar. */
  async guardarUbicacionDespacho(id: string, bodegaId: string, ubicacionId: string): Promise<void> {
    await this.local.set(this.claveUbicacionDespacho(id), JSON.stringify({ bodegaId, ubicacionId }));
  }

  /** Lo elegido al aprobar esta requisición en este dispositivo (o null). */
  async ubicacionDespacho(id: string): Promise<{ bodegaId: string; ubicacionId: string } | null> {
    try {
      const raw = await this.local.get(this.claveUbicacionDespacho(id));
      if (!raw) return null;
      const v = JSON.parse(raw) as { bodegaId?: string; ubicacionId?: string };
      return v.bodegaId && v.ubicacionId ? { bodegaId: v.bodegaId, ubicacionId: v.ubicacionId } : null;
    } catch {
      return null;
    }
  }

  async olvidarUbicacionDespacho(id: string): Promise<void> {
    await this.local.remove(this.claveUbicacionDespacho(id)).catch(() => undefined);
  }

  /** AS7 — rechaza una requisición con una nota (RPC `rechazar_solicitud_material`). Online. */
  async rechazarRequisicion(id: string, nota: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('rechazar_solicitud_material', {
      p_solicitud_id: id,
      p_notas: nota,
    });
    if (error) throw new Error(error.message);
  }

  /**
   * BV11 — el ingeniero (solicitante) o inventario/flota-elevado edita la FECHA DE
   * NECESIDAD desde el detalle. Offline-safe por outbox (tipo_op 'requisicion_fecha'):
   * se guarda la fecha + motivo y el handler llama `requisicion_set_fecha_necesidad`.
   */
  async setFechaNecesidad(id: string, fecha: string, motivo: string | null): Promise<void> {
    const opId = crypto.randomUUID();
    await this.sync.enqueue({
      id: opId,
      tipo_op: 'requisicion_fecha',
      capturado_en: new Date().toISOString(),
      payload: { requisicion_id: id, fecha, motivo: motivo || null },
      resumen: { tipo: 'requisicion_fecha', requisicion_id: id, fecha },
    });
    await this.invalidarCache(id);
  }

  /** BV4 — coberturas de una requisición: qué movimiento cubrió qué renglón (para el
   *  aprobador). Detrás de comprobación de capacidad → [] si el RPC no está desplegado. */
  async cobertura(id: string): Promise<RequisicionCobertura[]> {
    try {
      const { data, error } = await this.supabase.client.rpc('requisicion_cobertura', { p_solicitud_id: id });
      if (error) return [];
      return (data as RequisicionCobertura[]) ?? [];
    } catch {
      return [];
    }
  }

  /** BV4 — el aprobador deshace un match dudoso ("¿revisar? No"). Online. */
  async desvincularCobertura(coberturaId: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('desvincular_cobertura', { p_id: coberturaId });
    if (error) {
      if (/function .* does not exist|not find the function|PGRST202/i.test(error.message || '')) {
        throw new Error(this.i18n.t('Desvincular la cobertura aún no está disponible.'));
      }
      throw new Error(error.message);
    }
  }

  /** Conteo de requisiciones pendientes para el badge de la bandeja. */
  async bandejaCount(): Promise<number> {
    try {
      const { data, error } = await this.supabase.client.rpc('requisiciones_bandeja_count');
      if (error) return 0;
      return (data as number) ?? 0;
    } catch {
      return 0;
    }
  }

  /** CT4 — `forzar=true` cuando el usuario ya vio el aviso de duplicado y decidió
   *  enviar igual (se manda como `p_forzar` al RPC del padre). */
  async enqueueSolicitud(input: SolicitudCaptura, forzar = false): Promise<void> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();
    await this.sync.enqueue({
      id,
      tipo_op: 'solicitud',
      capturado_en,
      payload: {
        id,
        proyecto_id: input.proyectoId,
        // CT4/CT7 — solo para pintar la fila "Enviando…" en Mis requisiciones
        // mientras no hay confirmación del servidor; el RPC no lo necesita.
        proyecto_nombre: input.proyectoNombre ?? null,
        urgencia: input.urgencia,
        notas: input.notas,
        items: input.items,
        // BO8 — congela la fecha elegida (o null si no se especificó). Ya viene como
        // YYYY-MM-DD local del date input; el sync no la recalcula.
        fecha_necesidad: input.fechaNecesidad || null,
        forzar,
      },
      resumen: { tipo: 'solicitud', capturado_en, items: input.items.length },
    });
    // CT4/CT7 — NO se refresca aquí: el servidor todavía no la tiene. La fila
    // "Enviando…" sale de `misSolicitudesConPendientes()` (lee el outbox local);
    // la pantalla se refresca sola cuando `sync.changed` avisa que el outbox cambió.
  }

  /** DX4 — invoca la edge y clasifica el resultado real (enviado / omitido / fallo). */
  private async enviarCorreoSolicitud(solicitudId: string): Promise<ResultadoNotificar> {
    try {
      const res = await this.supabase.client.functions.invoke('notificar-solicitud', {
        body: { tipo: 'material', solicitudId, evento: 'creada' },
      });
      return evaluarRespuestaNotificar(res);
    } catch (e) {
      return { estado: 'fallo', motivo: e instanceof Error ? e.message : String(e) };
    }
  }

  private registerHandler(): void {
    // BV11 — editar la fecha de necesidad (offline-safe).
    this.sync.register('requisicion_fecha', async (payload) => {
      const { error } = await this.supabase.client.rpc('requisicion_set_fecha_necesidad', {
        p_id: payload['requisicion_id'],
        p_fecha: payload['fecha'],
        p_motivo: payload['motivo'] ?? null,
      });
      if (error) throwSyncError(error);
    });

    this.sync.register('solicitud', async (payload) => {
      const { error } = await this.supabase.client.rpc('crear_solicitud_app', {
        p_id: payload['id'],
        p_proyecto_id: payload['proyecto_id'],
        p_urgencia: payload['urgencia'],
        p_notas: payload['notas'] ?? null,
        p_items: payload['items'],
        p_fecha_necesidad: payload['fecha_necesidad'] ?? null, // BO8
        // CT4 — el usuario ya vio el aviso de posible duplicado y decidió enviar igual.
        p_forzar: payload['forzar'] ?? false,
      });
      if (error) throwSyncError(error);

      // B3/U25 — inteligencia de "Otro/s": los materiales del "08 Otros" (sin
      // articulo_id, texto libre) se registran estructurados en otros_valores
      // (contexto 'material'). Best-effort: no falla el sync de la solicitud.
      const items = (payload['items'] as Array<{ articulo_id: string | null; descripcion?: string }>) ?? [];
      for (const it of items) {
        const desc = it.descripcion?.trim();
        if (!it.articulo_id && desc) {
          try {
            await this.supabase.client.rpc('registrar_otro_valor', {
              p_contexto: 'material',
              p_valor: desc,
              p_referencia_id: payload['id'],
            });
          } catch {
            /* intelligence-only: never block the solicitud sync */
          }
        }
      }

      // Same email notification the web fires (notificar-solicitud edge fn).
      // DX4 — antes era fire-and-forget MUDO: `invoke` no rechaza, devuelve {error}, así
      // que el `.catch` nunca corría y un fallo no dejaba rastro. Ahora se lee el
      // resultado; si falla se encola un reintento propio (op 'solicitud_correo') que el
      // outbox reintenta con backoff y, si no cede, queda visible como "atascado".
      // La solicitud ya está en SGC: un fallo del correo NUNCA hace fallar este sync.
      const id = String(payload['id']);
      const r = await this.enviarCorreoSolicitud(id);
      if (r.estado === 'fallo') {
        console.warn('[solicitud] correo falló, se reintentará:', r.motivo);
        await this.sync.enqueue({
          id: crypto.randomUUID(),
          tipo_op: 'solicitud_correo',
          capturado_en: new Date().toISOString(),
          payload: { id },
          fotos: [],
          resumen: { solicitud_id: id, motivo: r.motivo },
        });
      } else if (r.estado === 'omitido') {
        console.info('[solicitud] correo omitido:', r.motivo);
      }
    });

    // DX4 — reintento del correo de una requisición (transitorio → backoff del outbox).
    this.sync.register('solicitud_correo', async (payload) => {
      const r = await this.enviarCorreoSolicitud(String(payload['id']));
      if (r.estado === 'fallo') throw new Error(r.motivo); // Error plano = transitorio
    });
  }
}
