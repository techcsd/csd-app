import { inject, Injectable } from '@angular/core';
import { ConductoresService } from './conductores.service';
import { SupabaseService } from './supabase.service';
import { UserContextService } from './user-context.service';
import { CatalogService, ListaCatalogo } from '../sync/catalog.service';
import { throwSyncError, SyncService } from '../sync/sync.service';
import { AudioNotasService, AudioNotaMeta } from './audio-notas.service';
import { db } from '../db/app-db';
import { fechaLocalISO } from '../util/fecha';
import {
  AsignacionResultado,
  CombustibleNivel,
  DanoCaptura,
  EntregaAbierta,
  EntregaTipo,
  FOTOS_REQUERIDAS,
  MiAsignacion,
  PendientesTransporte,
  VehiculoDetalle,
  VehiculoDisponible,
  VehiculoStats,
  vehiculoIdentidad,
} from '../models/transporte.model';

/** CK1/F4 — un vehículo AUTORIZADO al chofer privado, con etiqueta + vigencia. */
export interface VehiculoAutorizado {
  vehiculoId: string;
  etiqueta: string;
  desde: string | null;
  hasta: string | null;
}

/**
 * A2 — "Mi unidad" (RPC `mi_unidad()`): el vehículo que el chofer tiene EN USO
 * ahora mismo (`origen='uso'`) o, si no tiene ninguno tomado, el que tiene
 * ASIGNADO formalmente (`origen='asignacion'`). `visible=false` significa que el
 * vehículo existe pero está fuera del pool normal (p. ej. `no_disponible` por
 * documentos vencidos) — NO confundir con "sin vehículo" (0 filas). `en_uso_por`
 * puede ser OTRO usuario (alguien tomó mi asignación mientras yo no la usaba).
 */
export interface MiUnidad {
  vehiculo_id: string | null;
  placa: string;
  alias: string | null;
  marca: string;
  modelo: string;
  estado: string;
  visible: boolean;
  origen: 'uso' | 'asignacion';
  asignacion_desde: string | null;
  en_uso_por: string | null;
  en_uso_por_nombre: string | null;
  en_uso_por_mi: boolean;
}

const REQUIRED_SLOTS = FOTOS_REQUERIDAS.map((f) => f.slot);
const CATALOG_PENDIENTES = 'pendientes_transporte';
const CATALOG_VEH_DETALLE = 'veh_detalle'; // + `:${vehiculoId}`
// AC14/AC5 — bump a _v2: ahora traemos medida_uso (telehandler = 'horas') para
// elegir la plantilla por tipo y el día programado del reporte semanal.
const CATALOG_DISPONIBLES = 'vehiculos_disponibles_v2';
const CATALOG_MIS_ASIGNACIONES = 'mis_asignaciones';

/** Editable vehicle fields for the admin create/edit form. */
export interface VehiculoEditable {
  placa: string;
  marca: string;
  modelo: string;
  anio: number;
  tipo: string;
  estado: string;
  kilometraje: number;
  vencimientoMatricula: string | null;
  vencimientoSeguro: string | null;
  kmUltimoMantenimiento: number | null;
  intervaloMantenimientoKm: number;
  // S20 — rendimiento esperado (km/gal) para las alertas de consumo (paridad web).
  rendimientoEsperadoKmGal: number | null;
  notas: string | null;
  // V1/V2 — identificadores y pólizas del vehículo.
  vin: string | null;
  numeroMatricula: string | null;
  numeroSeguro: string | null;
  aseguradora: string | null;
  // AA18 — color del vehículo (select + Otro).
  color: string | null;
  // AA18 — medida de uso: 'km' (default) o 'horas' (horómetro; maquinaria).
  medidaUso: string;
  // AA17 — clasificación 'obra' | 'oficina'.
  uso: string;
  // W7 — dato de prueba (solo lo marca un admin; RLS lo oculta a no-admins).
  esPrueba: boolean;
}

/** A flota alert (avisos_flota) for the app's avisos screen. */
/** AT10 — una fila del panel "Vehículos en uso" (RPC vehiculos_en_uso). */
export interface VehiculoEnUso {
  vehiculo_id: string;
  placa: string;
  alias?: string | null; // BV2 — si el RPC lo trae, manda en vehiculoIdentidad
  marca: string | null;
  modelo: string | null;
  color: string | null; // AT9 — identificación completa "Marca Modelo · Color · Placa"
  usuario_id: string;
  usuario_nombre: string | null;
  desde: string;
  km_inicio: number | null;
  nivel_inicio: string | null;
  es_prueba?: boolean; // AT14 — para el toggle admin "mostrar datos de prueba"
}

export interface FlotaAviso {
  id: string;
  tipo: string;
  vehiculo_id: string | null;
  conductor_id: string | null;
  mensaje: string | null;
  severidad: string | null;
  estado: string;
  created_at: string;
  vehiculo?: { placa: string; marca?: string | null; modelo?: string | null; color?: string | null; estado: string } | null;
}

/** AI13 — alertas del vehículo (documentos por vencer, mantenimiento, placa PP). */
export interface AlertasVehiculo {
  vehiculo_id: string;
  placa: string;
  vencimiento_matricula: string | null;
  vencimiento_seguro: string | null;
  kilometraje: number | null;
  km_ultimo_mantenimiento: number | null;
  intervalo_mantenimiento_km: number | null;
  km_faltan_mantenimiento: number | null;
  medida_uso?: string | null;
  avisos: { id: string; tipo: string; mensaje: string | null; severidad: string | null; estado: string; created_at: string }[];
  placas_pp: { id: string; placa_pp: string | null; vencimiento: string | null; estado: string | null }[];
}

/** AI13/AK16 — captura de "reportar novedad de vehículo" (foto + video + voz). */
export interface NovedadCaptura {
  vehiculoId: string;
  descripcion: string;
  severidad: 'baja' | 'media' | 'alta';
  fotos: Blob[];
  /** AK16 — videos adjuntos (cámara). Suben al bucket vehiculos, col videos[]. */
  videos?: Blob[];
  /** AK16 — notas de voz (patrón AH13, entidad_tipo aviso_flota, bucket vehiculos). */
  notasVoz?: Blob[];
}

/** AK16 — "Mis reportes" del chofer (mis_novedades_reportadas). */
export interface MiNovedad {
  id: string;
  vehiculo_id: string;
  placa: string | null;
  mensaje: string;
  severidad: string;
  estado: string;
  fotos: string[];
  videos: string[];
  created_at: string;
  atendido_por: string | null;
  atendido_por_nombre: string | null;
  atendido_at: string | null;
  nota_atencion: string | null;
}

/** Input the checklist wizard hands to enqueueEntrega(). */
export interface EntregaCaptura {
  vehiculoId: string;
  tipo: EntregaTipo;
  km: number;
  combustible: CombustibleNivel;
  observacion: string | null;
  gps: { lat: number; lng: number } | null;
  /** slot → compressed photo blob (the 6 required shots). */
  fotos: Record<string, Blob>;
  firma: Blob;
  danos: Array<DanoCaptura & { blob: Blob }>;
  placa: string;
  /** Z14 — recibir un vehículo que figura entregado a otro (traspaso confirmado). */
  forzarHandover?: boolean;
}

/**
 * Transporte data + the vehicle-checklist write path. Reads go through the
 * catalog cache (offline-friendly); the checklist write is enqueued in the
 * outbox and committed by the registered handler when online.
 */
@Injectable({ providedIn: 'root' })
export class VehiculosService {
  private supabase = inject(SupabaseService);
  private catalog = inject(CatalogService);
  private ctx = inject(UserContextService);
  private sync = inject(SyncService);
  private audioNotas = inject(AudioNotasService);
  private conductores = inject(ConductoresService);

  constructor() {
    this.registerHandler();
  }

  /** Minimal vehicle header for the checklist/profile (placa/modelo/km + foto U6
   *  + V1/V2 VIN/números). */
  async getVehiculo(id: string): Promise<{
    id: string;
    placa: string;
    marca: string;
    modelo: string;
    color: string | null; // AT9
    anio: number | null; // Z10
    kilometraje: number;
    foto_path: string | null;
    vin: string | null;
    numero_matricula: string | null;
    numero_seguro: string | null;
    aseguradora: string | null;
  } | null> {
    const { data, error } = await this.supabase.client
      .from('vehiculos')
      .select('id, placa, marca, modelo, color, anio, kilometraje, fotos, vin, numero_matricula, numero_seguro, aseguradora')
      .eq('id', id)
      .single();
    if (error) {
      // Offline: fall back to whatever the pending list cached.
      const p = await this.catalog.read<PendientesTransporte>(CATALOG_PENDIENTES);
      const hit = [...(p?.a_cargo ?? []), ...(p?.por_recibir ?? [])].find(
        (v) => v.vehiculo_id === id,
      );
      return hit
        ? {
            id,
            placa: hit.placa,
            marca: hit.marca,
            modelo: hit.modelo,
            color: (hit as { color?: string | null }).color ?? null, // AT9 (offline cache may lack it)
            anio: hit.anio ?? null, // Z10
            kilometraje: hit.km,
            foto_path: null,
            vin: null,
            numero_matricula: null,
            numero_seguro: null,
            aseguradora: null,
          }
        : null;
    }
    const v = data as unknown as {
      id: string;
      placa: string;
      marca: string;
      modelo: string;
      color: string | null;
      anio: number | null;
      kilometraje: number;
      fotos: string[] | null;
      vin: string | null;
      numero_matricula: string | null;
      numero_seguro: string | null;
      aseguradora: string | null;
    };
    return {
      id: v.id,
      placa: v.placa,
      marca: v.marca,
      modelo: v.modelo,
      color: v.color ?? null, // AT9
      anio: v.anio ?? null, // Z10
      kilometraje: v.kilometraje,
      foto_path: (v.fotos ?? [])[0] ?? null,
      vin: v.vin ?? null,
      numero_matricula: v.numero_matricula ?? null,
      numero_seguro: v.numero_seguro ?? null,
      aseguradora: v.aseguradora ?? null,
    };
  }

  /**
   * Extended vehicle header for pre-use: expiry dates + maintenance interval,
   * cached per vehicle so licence/registration blocks and the maintenance line
   * keep working offline after the first online load.
   */
  async getVehiculoDetalle(id: string): Promise<VehiculoDetalle | null> {
    const data = await this.catalog.refresh<VehiculoDetalle>(
      `${CATALOG_VEH_DETALLE}:${id}`,
      async () => {
        const cols =
          'id, placa, alias, marca, modelo, color, anio, uso, medida_uso, tipo, kilometraje, vencimiento_matricula, vencimiento_seguro, km_ultimo_mantenimiento, intervalo_mantenimiento_km, intervalo_mantenimiento_horas, rendimiento_esperado_km_gal';
        const leer = (c: string) => this.supabase.client.from('vehiculos').select(c).eq('id', id).single();
        let { data, error } = await leer(`${cols}, proximo_mantenimiento_objetivo`);
        // 42703 = el servidor aún no tiene la columna (EN2): se lee como antes.
        if (error?.code === '42703') ({ data, error } = await leer(cols));
        if (error) throw new Error(error.message);
        return data as unknown as VehiculoDetalle;
      },
    );
    if (!data) return null;
    // U1 — reconciliación optimista: si hay ops en el outbox (recibir, combustible,
    // pre-uso, semanal, mantenimiento) con un km MAYOR aún sin confirmar, mostramos
    // ese km efectivo. El servidor lo alcanzará al drenar (regla no-retroceso).
    const kmEfectivo = await this.sync.kmEfectivo(id, data.kilometraje ?? null);
    const cfg = await this.conductores.getFlotaConfig();
    return {
      ...data,
      kilometraje: kmEfectivo ?? data.kilometraje,
      proximo_objetivo: data.proximo_mantenimiento_objetivo ?? null,
      topes: { km: cfg.precitaKm, horas: cfg.precitaHoras },
    };
  }

  /** U1 — km efectivo (servidor + outbox pendiente) para KmInput/perfil directos. */
  async kmEfectivo(id: string, kmServidor: number | null | undefined): Promise<number | null> {
    return this.sync.kmEfectivo(id, kmServidor);
  }

  /**
   * S29 — pre-check ONLINE de que el vehículo existe y sigue activo, antes de
   * dejar llenar/enviar "Recibir vehículo" (el RPC crear_entrega_vehiculo lanza
   * "Vehículo no encontrado o inactivo" si no). Devuelve:
   *  - true  → existe y activo (ok)
   *  - false → no existe o activo=false (bloquear + avisar)
   *  - null  → no se pudo verificar (offline/error) → NO bloquear el trabajo de campo
   */
  async estaActivo(id: string): Promise<boolean | null> {
    try {
      const { data, error } = await this.supabase.client
        .from('vehiculos')
        .select('activo')
        .eq('id', id)
        .maybeSingle();
      if (error) return null; // offline / error → no podemos saber, no bloquear
      if (!data) return false; // ya no existe
      return (data as { activo: boolean }).activo !== false;
    } catch {
      return null;
    }
  }

  /** S29 — fuerza que el pool "por recibir / a cargo" se recargue del servidor. */
  async invalidatePendientes(): Promise<void> {
    await this.catalog.invalidate(CATALOG_PENDIENTES);
  }

  /**
   * W3 — recepción de entrega ABIERTA del vehículo (si la hay). Devuelve el
   * conductor que lo tiene y `es_mia` (si es del usuario actual), o null si no
   * hay ninguna abierta / offline / error. Se usa como pre-check al recibir para
   * no dejar un bloqueante ciego (el RPC crear_entrega ya es idempotente).
   */
  async entregaAbiertaDe(vehiculoId: string): Promise<EntregaAbierta | null> {
    if (!vehiculoId) return null;
    try {
      const { data, error } = await this.supabase.client.rpc('entrega_abierta_de', {
        p_vehiculo_id: vehiculoId,
      });
      if (error) return null;
      return (data as EntregaAbierta | null) ?? null;
    } catch {
      return null;
    }
  }

  /** Vehicles to receive / already in charge, cached for offline. */
  async misPendientes(): Promise<PendientesTransporte> {
    const data = await this.catalog.refresh<PendientesTransporte>(CATALOG_PENDIENTES, async () => {
      const { data, error } = await this.supabase.client.rpc('mis_pendientes_transporte');
      if (error) throw new Error(error.message);
      return (data as PendientesTransporte) ?? { a_cargo: [], por_recibir: [] };
    });
    return data ?? { a_cargo: [], por_recibir: [] };
  }

  /**
   * P4 — vehículos con una RECEPCIÓN de entrega encolada (pending/syncing/error)
   * en el outbox. Sirve para reconciliar el listado "por recibir" localmente
   * mientras el servidor aún no confirma: el vehículo se marca "Enviando…" y no
   * vuelve a aparecer como pendiente antes de que drene la cola.
   */
  async entregasRecepcionPendientes(): Promise<Set<string>> {
    const ops = await db.outbox.where('estado').anyOf('pending', 'syncing', 'error').toArray();
    const ids = ops
      .filter((o) => o.tipo_op === 'vehiculo_entrega' && o.payload['tipo'] === 'recepcion')
      // Z14c — una recepción RECHAZADA por el servidor (error permanente, p. ej.
      // "Vehículo entregado a otra persona") NO es una asignación: no debe dejar
      // rastro en "Asignados a mí" / "Tus vehículos" ni marcarse "Enviando…".
      // Solo reconciliamos las que siguen en vuelo (pending/syncing) o en reintento
      // transitorio (error de red, permanente=false, aún recuperable). El estado
      // se confirma con la aceptación del servidor; si rechaza → rollback limpio.
      .filter((o) => !(o.estado === 'error' && o.permanente === true))
      .map((o) => o.payload['vehiculo_id'] as string)
      .filter(Boolean);
    return new Set(ids);
  }

  /** Whole active fleet (any estado) for the browse/profile list, cached. */
  async getFlota(): Promise<VehiculoDisponible[]> {
    return (await this.getFlotaDetailed()).items;
  }

  /**
   * BL2 — igual que `getFlota`, pero DISTINGUE "no hay vehículos" de "la consulta
   * falló" (8ª regla). La lista de Vehículos usa `failed` para mostrar
   * error+reintento en vez de afirmar "no hay vehículos activos en la flota" cuando
   * en realidad se cayó la red/RLS.
   */
  async getFlotaDetailed(): Promise<ListaCatalogo<VehiculoDisponible>> {
    const res = await this.catalog.refreshDetailed<VehiculoDisponible[]>('flota_vehiculos', async () => {
      const { data, error } = await this.supabase.client
        .from('vehiculos')
        .select('id, placa, alias, marca, modelo, color, anio, tipo, kilometraje, estado, activo, fotos, es_prueba')
        .eq('activo', true)
        .order('placa', { ascending: true });
      if (error) throw new Error(error.message);
      return ((data as Array<Record<string, unknown>>) ?? []).map((v) => ({
        vehiculo_id: v['id'] as string,
        placa: v['placa'] as string,
        alias: (v['alias'] as string) ?? null, // BV2
        marca: (v['marca'] as string) ?? '',
        modelo: (v['modelo'] as string) ?? '',
        color: (v['color'] as string) ?? null, // AT9
        anio: (v['anio'] as number) ?? null, // Z10
        tipo: (v['tipo'] as string) ?? '',
        km: (v['kilometraje'] as number) ?? 0,
        foto_path: ((v['fotos'] as string[] | null) ?? [])[0] ?? null,
        es_prueba: (v['es_prueba'] as boolean) ?? false,
      }));
    });
    return { items: res.data ?? [], failed: res.failed, fromCache: res.fromCache };
  }

  /**
   * AT10 — flota EN USO ahora mismo: quién tiene cada vehículo y desde cuándo
   * (RPC `vehiculos_en_uso`, gate flota-elevado server-side). Para el panel
   * "Vehículos en uso" dentro de Vehículos.
   */
  async getVehiculosEnUso(): Promise<VehiculoEnUso[]> {
    const { data, error } = await this.supabase.client.rpc('vehiculos_en_uso');
    if (error) throw new Error(error.message);
    // AT14 — el RPC `vehiculos_en_uso` ya OCULTA server-side los `es_prueba` a los
    // no-admins (`(not es_prueba) or is_admin`), así que un no-admin nunca recibe
    // filas de prueba. Pero el RPC NO devuelve la columna `es_prueba`, por lo que
    // el toggle "Mostrar datos de prueba" del admin no puede ocultarlas en el panel
    // "En uso". TODO AT14: exponer `es_prueba` en el RETURN de sgc.vehiculos_en_uso
    // (server-side) para poder filtrarlas también en la vista del admin.
    return ((data as VehiculoEnUso[]) ?? []);
  }

  /** Vehicles available to self-assign (activo + estado disponible), cached. */
  async getVehiculosDisponibles(): Promise<VehiculoDisponible[]> {
    return (await this.getVehiculosDisponiblesDetailed()).items;
  }

  /**
   * BL2 — igual que `getVehiculosDisponibles`, pero DISTINGUE "no hay vehículos"
   * de "la consulta falló" (8ª regla). El picker usa `failed` para mostrar
   * error+reintento en vez del texto que afirmaba una causa (asignación / fuera de
   * servicio) que esta query NUNCA evalúa.
   */
  async getVehiculosDisponiblesDetailed(): Promise<ListaCatalogo<VehiculoDisponible>> {
    const res = await this.catalog.refreshDetailed<VehiculoDisponible[]>(CATALOG_DISPONIBLES, async () => {
      const { data, error } = await this.supabase.client
        .from('vehiculos')
        .select('id, placa, alias, marca, modelo, color, anio, tipo, medida_uso, kilometraje, estado, activo, fotos, es_prueba')
        .eq('activo', true)
        .not('estado', 'in', '(baja,no_disponible)')
        .order('placa', { ascending: true });
      if (error) throw new Error(error.message);
      return ((data as Array<Record<string, unknown>>) ?? []).map((v) => ({
        vehiculo_id: v['id'] as string,
        placa: v['placa'] as string,
        alias: (v['alias'] as string) ?? null, // BV2
        marca: (v['marca'] as string) ?? '',
        modelo: (v['modelo'] as string) ?? '',
        color: (v['color'] as string) ?? null, // AT9
        anio: (v['anio'] as number) ?? null, // Z10
        tipo: (v['tipo'] as string) ?? '',
        medida_uso: (v['medida_uso'] as string) ?? 'km', // AC14/AC5 — 'horas' = telehandler
        km: (v['kilometraje'] as number) ?? 0,
        foto_path: ((v['fotos'] as string[] | null) ?? [])[0] ?? null,
        es_prueba: (v['es_prueba'] as boolean) ?? false,
      }));
    });
    // AT14 — un vehículo `es_prueba` NUNCA se OFRECE a un no-admin (raíz del bug
    // "Amarok de prueba en uso por Misael"): se filtra aquí, en la única fuente que
    // alimenta todos los selectores (picker, asignarme, semanal, generar conduce…).
    // El admin (rol) SÍ los ve para QA.
    const rows = res.data ?? [];
    // DH1 (03-nov-2026) — CG7 RETIRADO: un chofer/conductor nunca debe tener una
    // pared que le impida tomar un vehículo o registrar su combustible (decisión de
    // Xaviel, mismo criterio que el backend aplicó a iniciar_uso_vehiculo). Antes el
    // CHOFER PRIVADO se recortaba a sus `vehiculo_autorizaciones` vigentes — con 0
    // filas (Flota nunca llegó a autorizar a nadie), el pool quedaba VACÍO y ni
    // siquiera podía intentarlo. `vehiculo_autorizaciones`/`misVehiculosAutorizadosIds()`
    // se conservan solo para el registro informativo de Perfil ("Mis vehículos
    // autorizados") y la pantalla de Flota (CJ12) — ya no filtran ningún selector.
    const items = this.ctx.esAdmin() ? rows : rows.filter((v) => !v.es_prueba);
    return { items, failed: res.failed, fromCache: res.fromCache };
  }

  /**
   * CG7 — IDs de los vehículos que el usuario tiene AUTORIZADOS y vigentes
   * (`vehiculo_autorizaciones`; la RLS deja leer solo las propias). Cacheado
   * (read-through) para que el selector del chofer privado funcione OFFLINE con la
   * última autorización conocida. La vigencia (desde/hasta) se evalúa en cliente.
   */
  async misVehiculosAutorizadosIds(): Promise<Set<string>> {
    const vigentes = await this.autorizacionesVigentes();
    return new Set(vigentes.map((a) => a.vehiculo_id));
  }

  /**
   * CG7/CK1 — lee las autorizaciones del usuario (`vehiculo_autorizaciones`, RLS
   * deja ver solo las propias), cacheado read-through bajo `veh_autorizados:<uid>`
   * (funciona OFFLINE con la última autorización conocida), y devuelve SOLO las
   * vigentes (vigencia desde/hasta evaluada en el día LOCAL de RD). Fuente única
   * compartida por `misVehiculosAutorizadosIds()` (selector) y
   * `misVehiculosAutorizados()` (lista de Perfil).
   */
  private async autorizacionesVigentes(): Promise<
    Array<{ vehiculo_id: string; desde: string | null; hasta: string | null }>
  > {
    const uid = this.ctx.profile()?.id;
    if (!uid) return [];
    const rows = await this.catalog.refresh<Array<{ vehiculo_id: string; desde: string | null; hasta: string | null }>>(
      `veh_autorizados:${uid}`,
      async () => {
        const { data, error } = await this.supabase.client
          .from('vehiculo_autorizaciones')
          .select('vehiculo_id, desde, hasta')
          .eq('usuario_id', uid)
          .eq('activa', true);
        if (error) throw new Error(error.message);
        return (data as Array<{ vehiculo_id: string; desde: string | null; hasta: string | null }>) ?? [];
      },
    );
    const hoy = fechaLocalISO(); // día LOCAL (RD, UTC-4)
    return (rows ?? []).filter(
      (a) => (!a.desde || a.desde <= hoy) && (!a.hasta || a.hasta >= hoy),
    );
  }

  /**
   * CK1/F4 — autorizaciones vigentes del CHOFER PRIVADO con etiqueta legible
   * (Marca Modelo · Color · Placa), para la sección "Mis vehículos autorizados"
   * de Perfil. La etiqueta se resuelve del MISMO pool que alimenta el selector de
   * vehículos (`getVehiculosDisponiblesDetailed`, cacheado offline; para el privado
   * ya viene recortado a SUS autorizados). Si una etiqueta no se puede resolver
   * (vehículo fuera de servicio / offline sin caché), cae a la placa conocida o al
   * id para que la lista SIEMPRE renderice. Comparte el fetch + la vigencia con
   * `misVehiculosAutorizadosIds()` (misma caché `veh_autorizados:<uid>`).
   */
  async misVehiculosAutorizados(): Promise<VehiculoAutorizado[]> {
    const vigentes = await this.autorizacionesVigentes();
    if (!vigentes.length) return [];
    // Mapa id→vehículo del pool del picker (best-effort: si falla, caemos al id).
    const pool = await this.getVehiculosDisponiblesDetailed().catch(
      () => ({ items: [] as VehiculoDisponible[], failed: true, fromCache: false }),
    );
    const porId = new Map<string, VehiculoDisponible>();
    for (const v of pool.items) porId.set(v.vehiculo_id, v);
    return vigentes.map((a) => {
      const v = porId.get(a.vehiculo_id);
      const etiqueta = (v ? vehiculoIdentidad(v) || v.placa : '') || a.vehiculo_id;
      return { vehiculoId: a.vehiculo_id, etiqueta, desde: a.desde, hasta: a.hasta };
    });
  }

  /**
   * A2 — "Mi unidad" (RPC `mi_unidad()`, ya desplegado en dev): el vehículo en
   * uso/asignado del usuario actual, o null si no tiene ninguno. Cacheado
   * read-through (patrón `veh_autorizados:<uid>`) bajo `mi_unidad:<uid>` para que
   * la card del hub y el picker (prioridad "mía primero") lean rápido offline.
   */
  async getMiUnidad(): Promise<MiUnidad | null> {
    const uid = this.ctx.profile()?.id;
    if (!uid) return null;
    const rows = await this.catalog.refresh<MiUnidad[]>(`mi_unidad:${uid}`, async () => {
      const { data, error } = await this.supabase.client.rpc('mi_unidad');
      if (error) throw new Error(error.message);
      return (data as MiUnidad[]) ?? [];
    });
    return (rows ?? [])[0] ?? null;
  }

  /**
   * A2 — el chofer no tiene ninguna unidad (ni uso ni asignación): le avisa a
   * Flota para que se la asignen. Reutiliza `notificar_modulo('flota', …)` del
   * padre (mismo patrón que `CL1Servicio.solicitarFirma` / avisos de flota) en
   * vez de un RPC nuevo — llega a jefe_flota + admin + logística (todos los que
   * tienen el módulo `flota`), que es justo a quién le toca asignar unidades.
   */
  async pedirUnidadAFlota(): Promise<void> {
    const nombre = this.ctx.profile()?.nombre || 'Un chofer';
    const { error } = await this.supabase.client.rpc('notificar_modulo', {
      p_modulo: 'flota',
      p_tipo: 'mi_unidad_solicitud',
      p_titulo: 'Solicitud de unidad',
      p_mensaje: `${nombre} no tiene vehículo asignado y necesita que le asignen uno.`,
      p_ruta: '/flota/vehiculos',
    });
    if (error) throw new Error(error.message);
  }

  /** U6 — foto_path (primera) por vehículo, para pintar fotos en listas. */
  async getFotosPaths(ids: string[]): Promise<Record<string, string | null>> {
    const map: Record<string, string | null> = {};
    if (!ids.length) return map;
    const { data, error } = await this.supabase.client
      .from('vehiculos')
      .select('id, fotos')
      .in('id', ids);
    if (error) return map;
    for (const v of (data as Array<{ id: string; fotos: string[] | null }>) ?? []) {
      map[v.id] = (v.fotos ?? [])[0] ?? null;
    }
    return map;
  }

  /** U6 — signed URL for a vehicle photo in the `vehiculos` bucket (or null). */
  async getFotoUrl(path: string | null | undefined): Promise<string | null> {
    if (!path) return null;
    const { data, error } = await this.supabase.client.storage
      .from('vehiculos')
      .createSignedUrl(path, 3600);
    if (error) return null;
    return data?.signedUrl ?? null;
  }

  /** The user's active assignments (vehiculo_asignaciones), cached for offline. */
  async getMisAsignaciones(): Promise<MiAsignacion[]> {
    const data = await this.catalog.refresh<MiAsignacion[]>(CATALOG_MIS_ASIGNACIONES, async () => {
      const { data: userData } = await this.supabase.client.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return [];
      const { data, error } = await this.supabase.client
        .from('vehiculo_asignaciones')
        .select(
          'id, desde, origen, vehiculo:vehiculos(id, placa, alias, marca, modelo, color, anio, tipo, kilometraje)',
        )
        .eq('usuario_id', uid)
        .eq('activa', true)
        .order('desde', { ascending: false });
      if (error) throw new Error(error.message);
      return ((data as Array<Record<string, unknown>>) ?? [])
        .filter((r) => r['vehiculo'])
        .map((r) => {
          const v = r['vehiculo'] as Record<string, unknown>;
          return {
            asignacion_id: r['id'] as string,
            vehiculo_id: v['id'] as string,
            placa: v['placa'] as string,
            alias: (v['alias'] as string) ?? null, // BV2
            marca: (v['marca'] as string) ?? '',
            modelo: (v['modelo'] as string) ?? '',
            color: (v['color'] as string) ?? null, // AT9
            anio: (v['anio'] as number) ?? null, // Z10
            tipo: (v['tipo'] as string) ?? '',
            km: (v['kilometraje'] as number) ?? 0,
            desde: r['desde'] as string,
            origen: (r['origen'] as string) ?? 'auto',
          };
        });
    });
    return data ?? [];
  }

  /**
   * AC8 — asignaciones ACTIVAS de toda la flota: vehiculo_id → nombre de quien lo
   * tiene. Se usa para excluir/deshabilitar en el selector de asignación (un
   * vehículo ya asignado no se puede volver a asignar). El chofer tiene el módulo
   * 'flota', así que la RLS le permite leerlas. Cacheado para uso offline.
   */
  async getAsignacionesActivas(): Promise<Record<string, string>> {
    const data = await this.catalog.refresh<Record<string, string>>('asignaciones_activas', async () => {
      const { data, error } = await this.supabase.client
        .from('vehiculo_asignaciones')
        .select('vehiculo_id, usuario:usuarios(nombre)')
        .eq('activa', true);
      if (error) throw new Error(error.message);
      const map: Record<string, string> = {};
      for (const r of (data as Array<Record<string, unknown>>) ?? []) {
        const u = r['usuario'] as { nombre?: string } | null;
        map[r['vehiculo_id'] as string] = u?.nombre ?? 'otro conductor';
      }
      return map;
    });
    return data ?? {};
  }

  /**
   * Self-assign a vehicle (online). Returns the data needed to chain straight
   * into the recepción checklist. Idempotent server-side via the client UUID.
   */
  async asignarme(vehiculoId: string, clientUuid?: string): Promise<AsignacionResultado> {
    const { data, error } = await this.supabase.client.rpc('asignarme_vehiculo', {
      p_vehiculo_id: vehiculoId,
      p_client_uuid: clientUuid ?? crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    // The pending/assignment lists changed; refresh best-effort.
    void this.misPendientes();
    void this.getMisAsignaciones();
    return data as AsignacionResultado;
  }

  /** Aggregated vehicle stats for the read-only profile (R4), cached offline. */
  async getVehiculoStats(id: string): Promise<VehiculoStats | null> {
    const data = await this.catalog.refresh<VehiculoStats | null>(`veh_stats:${id}`, async () => {
      const { data, error } = await this.supabase.client
        .from('v_vehiculo_stats')
        .select('*')
        .eq('vehiculo_id', id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as VehiculoStats) ?? null;
    });
    return data ?? null;
  }

  // ---- Gestión de vehículos (admin, RLS vehiculos:write = is_admin) ----

  /** Full editable vehicle row for the admin form (online). */
  async getVehiculoFull(id: string): Promise<(VehiculoEditable & { id: string; fotos: string[] }) | null> {
    const { data, error } = await this.supabase.client
      .from('vehiculos')
      .select(
        'id, placa, marca, modelo, anio, tipo, estado, kilometraje, vencimiento_matricula, vencimiento_seguro, km_ultimo_mantenimiento, intervalo_mantenimiento_km, rendimiento_esperado_km_gal, notas, fotos, vin, numero_matricula, numero_seguro, aseguradora, color, medida_uso, uso, es_prueba',
      )
      .eq('id', id)
      .single();
    if (error) throw new Error(error.message);
    const v = data as unknown as Record<string, unknown>;
    return {
      id: v['id'] as string,
      placa: (v['placa'] as string) ?? '',
      marca: (v['marca'] as string) ?? '',
      modelo: (v['modelo'] as string) ?? '',
      anio: (v['anio'] as number) ?? new Date().getFullYear(),
      tipo: (v['tipo'] as string) ?? '',
      estado: (v['estado'] as string) ?? 'activo',
      kilometraje: (v['kilometraje'] as number) ?? 0,
      vencimientoMatricula: (v['vencimiento_matricula'] as string) ?? null,
      vencimientoSeguro: (v['vencimiento_seguro'] as string) ?? null,
      kmUltimoMantenimiento: (v['km_ultimo_mantenimiento'] as number) ?? null,
      intervaloMantenimientoKm: (v['intervalo_mantenimiento_km'] as number) ?? 5000,
      rendimientoEsperadoKmGal: (v['rendimiento_esperado_km_gal'] as number) ?? null,
      notas: (v['notas'] as string) ?? null,
      fotos: (v['fotos'] as string[]) ?? [],
      vin: (v['vin'] as string) ?? null,
      numeroMatricula: (v['numero_matricula'] as string) ?? null,
      numeroSeguro: (v['numero_seguro'] as string) ?? null,
      aseguradora: (v['aseguradora'] as string) ?? null,
      color: (v['color'] as string) ?? null, // AA18
      medidaUso: (v['medida_uso'] as string) ?? 'km', // AA18
      uso: (v['uso'] as string) ?? 'obra', // AA17
      esPrueba: (v['es_prueba'] as boolean) ?? false,
    };
  }

  private toRow(input: VehiculoEditable): Record<string, unknown> {
    return {
      placa: input.placa.trim(),
      marca: input.marca.trim(),
      modelo: input.modelo.trim(),
      anio: input.anio,
      tipo: input.tipo.trim(),
      estado: input.estado,
      kilometraje: input.kilometraje,
      vencimiento_matricula: input.vencimientoMatricula || null,
      vencimiento_seguro: input.vencimientoSeguro || null,
      km_ultimo_mantenimiento: input.kmUltimoMantenimiento,
      intervalo_mantenimiento_km: input.intervaloMantenimientoKm,
      rendimiento_esperado_km_gal: input.rendimientoEsperadoKmGal,
      notas: input.notas?.trim() || null,
      vin: input.vin?.trim() || null,
      numero_matricula: input.numeroMatricula?.trim() || null,
      numero_seguro: input.numeroSeguro?.trim() || null,
      aseguradora: input.aseguradora?.trim() || null,
      color: input.color?.trim() || null, // AA18
      medida_uso: input.medidaUso || 'km', // AA18
      uso: input.uso || 'obra', // AA17
      es_prueba: input.esPrueba, // W7
    };
  }

  /** Create a vehicle (admin). Returns the new id. */
  async crearVehiculo(input: VehiculoEditable): Promise<string> {
    const { data, error } = await this.supabase.client
      .from('vehiculos')
      .insert({ ...this.toRow(input), activo: true })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    await this.getFlota();
    return (data as { id: string }).id;
  }

  /** Update a vehicle (admin). */
  async actualizarVehiculo(id: string, input: VehiculoEditable): Promise<void> {
    const { error } = await this.supabase.client
      .from('vehiculos')
      .update({ ...this.toRow(input), updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(error.message);
    await this.getFlota();
  }

  /** Upload a vehicle photo to the `vehiculos` bucket and make it the primary. */
  async subirFotoVehiculo(id: string, blob: Blob): Promise<void> {
    const path = `${id}/perfil_${crypto.randomUUID()}.jpg`;
    const { error: upErr } = await this.supabase.client.storage
      .from('vehiculos')
      .upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
    if (upErr) throw new Error(upErr.message);
    // Prepend the new photo as the primary (keep existing ones).
    const { data } = await this.supabase.client.from('vehiculos').select('fotos').eq('id', id).single();
    const fotos = ((data as { fotos: string[] } | null)?.fotos ?? []).filter((p) => p !== path);
    const { error } = await this.supabase.client
      .from('vehiculos')
      .update({ fotos: [path, ...fotos], foto_portada: path }) // AA19 — la nueva es portada
      .eq('id', id);
    if (error) throw new Error(error.message);
    await this.getFlota();
  }

  /** AA19 — sube una foto al storage y devuelve su path (sin tocar la fila). */
  async subirFotoStorage(id: string, blob: Blob): Promise<string> {
    const path = `${id}/perfil_${crypto.randomUUID()}.jpg`;
    const { error } = await this.supabase.client.storage
      .from('vehiculos')
      .upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
    if (error) throw new Error(error.message);
    return path;
  }

  /** AA19 — persiste el ORDEN de las fotos + la portada (foto_portada = la 1ª). */
  async guardarFotosOrden(id: string, fotos: string[]): Promise<void> {
    const { error } = await this.supabase.client
      .from('vehiculos')
      .update({ fotos, foto_portada: fotos[0] ?? null })
      .eq('id', id);
    if (error) throw new Error(error.message);
    await this.getFlota();
  }

  /**
   * Assign a vehicle to another driver (admin/flota). Deactivates other active
   * assignments for that vehicle and inserts a new active one (clean handoff).
   */
  async asignarAConductor(vehiculoId: string, conductorId: string, usuarioId: string | null): Promise<void> {
    await this.supabase.client
      .from('vehiculo_asignaciones')
      .update({ activa: false, hasta: new Date().toISOString() })
      .eq('vehiculo_id', vehiculoId)
      .eq('activa', true);
    const { error } = await this.supabase.client.from('vehiculo_asignaciones').insert({
      vehiculo_id: vehiculoId,
      conductor_id: conductorId,
      usuario_id: usuarioId,
      activa: true,
      origen: 'admin',
    });
    if (error) throw new Error(error.message);
    void this.misPendientes();
    void this.getMisAsignaciones();
  }

  // ---- Avisos de flota (R6/R9) ----

  /** Pending flota alerts (pre-cita, seguro/matrícula, hallazgos…), cached. */
  async getAvisosFlota(): Promise<FlotaAviso[]> {
    const data = await this.catalog.refresh<FlotaAviso[]>('avisos_flota', async () => {
      const { data, error } = await this.supabase.client
        .from('avisos_flota')
        .select('id, tipo, vehiculo_id, conductor_id, mensaje, severidad, estado, created_at, vehiculo:vehiculos(placa, marca, modelo, color, estado)')
        .eq('estado', 'pendiente')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data as unknown as FlotaAviso[]) ?? [];
    });
    return data ?? [];
  }

  /** Reactivate a vehicle marked no_disponible + close its blocking alert (R6). */
  async reactivarVehiculo(id: string, nota: string | null): Promise<void> {
    const { error } = await this.supabase.client.rpc('reactivar_vehiculo', { p_id: id, p_nota: nota ?? null });
    if (error) throw new Error(error.message);
    await this.getFlota();
    await this.getAvisosFlota();
  }

  /** Mark any flota alert as attended (admin/flota). */
  async atenderAviso(id: string, nota: string | null): Promise<void> {
    const { data: userData } = await this.supabase.client.auth.getUser();
    const { error } = await this.supabase.client
      .from('avisos_flota')
      .update({
        estado: 'atendido',
        atendido_por: userData.user?.id ?? null,
        atendido_at: new Date().toISOString(),
        nota_atencion: nota?.trim() || 'Atendido desde la app',
      })
      .eq('id', id);
    if (error) throw new Error(error.message);
    await this.getAvisosFlota();
  }

  /** AS15 — marcar VARIOS avisos como atendidos de una (masivo). Devuelve cuántos. */
  async atenderAvisos(ids: string[], nota: string | null): Promise<number> {
    if (!ids.length) return 0;
    const { data: userData } = await this.supabase.client.auth.getUser();
    const { error } = await this.supabase.client
      .from('avisos_flota')
      .update({
        estado: 'atendido',
        atendido_por: userData.user?.id ?? null,
        atendido_at: new Date().toISOString(),
        nota_atencion: nota?.trim() || 'Atendido en lote desde la app',
      })
      .in('id', ids);
    if (error) throw new Error(error.message);
    await this.getAvisosFlota();
    return ids.length;
  }

  /** Queue a checklist. Works fully offline; syncs when there's signal. */
  async enqueueEntrega(input: EntregaCaptura): Promise<void> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();

    const fotos = [
      ...REQUIRED_SLOTS.map((slot) => ({
        id: crypto.randomUUID(),
        bucket: 'vehiculos',
        path: `${id}/${slot}.jpg`,
        slot,
        blob: input.fotos[slot],
      })),
      {
        id: crypto.randomUUID(),
        bucket: 'vehiculos',
        path: `${id}/firma.png`,
        slot: 'firma',
        blob: input.firma,
      },
      ...input.danos.map((d, i) => ({
        id: crypto.randomUUID(),
        bucket: 'vehiculos',
        path: `${id}/dano_${i}.jpg`,
        slot: `dano_${i}`,
        blob: d.blob,
      })),
    ];

    await this.sync.enqueue({
      id,
      tipo_op: 'vehiculo_entrega',
      capturado_en,
      payload: {
        id,
        vehiculo_id: input.vehiculoId,
        tipo: input.tipo,
        km: input.km,
        combustible: input.combustible,
        tiene_danos: input.danos.length > 0,
        observacion: input.observacion,
        gps: input.gps,
        capturado_en,
        forzar_handover: input.forzarHandover ?? false, // Z14
        danos: input.danos.map((d) => ({ zona: d.zona, descripcion: d.descripcion })),
      },
      fotos,
      resumen: { tipo: input.tipo, placa: input.placa, km: input.km, capturado_en },
    });

    // The pending list changes after a capture; refresh best-effort.
    void this.misPendientes();
  }

  /** AI13 — alertas del vehículo asignado (pestaña "Alertas" de Aviso de vehículo). */
  async getAlertasVehiculo(vehiculoId: string): Promise<AlertasVehiculo | null> {
    if (!vehiculoId) return null;
    const { data, error } = await this.supabase.client.rpc('alertas_vehiculo', { p_vehiculo_id: vehiculoId });
    if (error) throw new Error(error.message);
    return (data as AlertasVehiculo) ?? null;
  }

  /**
   * AI13 — el chofer reporta una novedad/daño del vehículo (→ bandeja Flota > Avisos
   * + push a jefe de flota/admin). Offline-safe por outbox: sube las fotos al bucket
   * `vehiculos` y llama `reportar_novedad_vehiculo` con las rutas.
   */
  async reportarNovedad(input: NovedadCaptura): Promise<void> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();
    const fotos = input.fotos.map((blob, i) => ({
      id: crypto.randomUUID(),
      bucket: 'vehiculos',
      path: `novedades/${input.vehiculoId}/${id}-${i}.jpg`,
      slot: `foto_${i}`,
      blob,
    }));
    // AK16 — videos (bucket vehiculos, col videos[]).
    const videos = (input.videos ?? []).map((blob, i) => ({
      id: crypto.randomUUID(),
      bucket: 'vehiculos',
      path: `novedades/${input.vehiculoId}/${id}-video-${i}.${this.videoExt(blob)}`,
      slot: `video_${i}`,
      blob,
    }));
    // AK16 — notas de voz (patrón AH13). Path por el id del op (idempotente);
    // el commit real usa el aviso.id que devuelve la RPC.
    const { fotos: audioFotos, audios } = this.audioNotas.buildAttachments(
      'aviso_flota',
      id,
      'vehiculos',
      input.notasVoz ?? [],
    );
    await this.sync.enqueue({
      id,
      tipo_op: 'aviso_novedad_vehiculo',
      capturado_en,
      payload: {
        id,
        vehiculo_id: input.vehiculoId,
        descripcion: input.descripcion,
        severidad: input.severidad,
        n_fotos: fotos.length,
        n_videos: videos.length,
        audios,
      },
      fotos: [...fotos, ...videos, ...audioFotos],
      resumen: { vehiculo_id: input.vehiculoId, severidad: input.severidad, capturado_en },
    });
  }

  /** AK16 — extensión del video según su mime (mp4/webm/mov). */
  private videoExt(blob: Blob): string {
    const t = (blob.type || '').toLowerCase();
    if (t.includes('mp4')) return 'mp4';
    if (t.includes('quicktime') || t.includes('mov')) return 'mov';
    if (t.includes('webm')) return 'webm';
    return 'mp4';
  }

  /** AK16 — "Mis reportes" del chofer (novedades que YO reporté, con estado). */
  async misNovedadesReportadas(desde?: string | null, hasta?: string | null): Promise<MiNovedad[]> {
    const { data, error } = await this.supabase.client.rpc('mis_novedades_reportadas', {
      p_desde: desde ?? null,
      p_hasta: hasta ?? null,
    });
    if (error) throw new Error(error.message);
    return (data as MiNovedad[]) ?? [];
  }

  private registerHandler(): void {
    this.sync.register('vehiculo_entrega', async (payload, photoPaths) => {
      const fotos = REQUIRED_SLOTS.map((slot) => ({ slot, path: photoPaths[slot] }));
      const danos = (payload['danos'] as Array<{ zona: string; descripcion: string }>).map(
        (d, i) => ({ zona: d.zona, descripcion: d.descripcion, foto_path: photoPaths[`dano_${i}`] }),
      );

      const { error } = await this.supabase.client.rpc('crear_entrega_vehiculo', {
        p_id: payload['id'],
        p_vehiculo_id: payload['vehiculo_id'],
        p_tipo: payload['tipo'],
        p_km: payload['km'],
        p_combustible: payload['combustible'],
        p_tiene_danos: payload['tiene_danos'],
        p_danos: danos,
        p_firma_url: photoPaths['firma'],
        p_fotos: fotos,
        p_gps: payload['gps'] ?? null,
        p_capturado_en: payload['capturado_en'],
        p_observacion: payload['observacion'] ?? null,
        p_forzar_handover: payload['forzar_handover'] ?? false, // Z14
      });
      // A returned error is a server rejection (validation) → don't retry forever.
      if (error) throwSyncError(error);

      // P7 — la entrega/recepción avanza vehiculos.kilometraje (regla no-retroceso,
      // SGC). Al sincronizar, invalidar las caches con km para reflejar el nuevo.
      const vehId = payload['vehiculo_id'] as string;
      await this.catalog.invalidate(`veh_detalle:${vehId}`);
      await this.catalog.invalidate('pendientes_transporte');
      await this.catalog.invalidate('flota_vehiculos');
      await this.catalog.invalidate('mis_asignaciones'); // AF21
    });

    // AI13/AK16 — reportar novedad → avisos_flota (bandeja Flota) + push.
    // Sube fotos + VIDEOS y registra NOTAS DE VOZ (AH13) tras crear el aviso.
    this.sync.register('aviso_novedad_vehiculo', async (payload, photoPaths) => {
      const n = (payload['n_fotos'] as number) ?? 0;
      const fotoPaths: string[] = [];
      for (let i = 0; i < n; i++) {
        const p = photoPaths[`foto_${i}`];
        if (p) fotoPaths.push(p);
      }
      const nv = (payload['n_videos'] as number) ?? 0;
      const videoPaths: string[] = [];
      for (let i = 0; i < nv; i++) {
        const p = photoPaths[`video_${i}`];
        if (p) videoPaths.push(p);
      }
      const { data, error } = await this.supabase.client.rpc('reportar_novedad_vehiculo', {
        p_vehiculo_id: payload['vehiculo_id'],
        p_descripcion: payload['descripcion'],
        p_severidad: payload['severidad'] ?? 'media',
        p_fotos: fotoPaths,
        p_videos: videoPaths,
      });
      if (error) throwSyncError(error);
      // AK16 — registrar las notas de voz sobre el aviso recién creado (idempotente).
      const avisoId = data as string | null;
      const audios = payload['audios'] as AudioNotaMeta[] | undefined;
      if (avisoId && audios?.length) {
        await this.audioNotas.commit('aviso_flota', avisoId, audios, photoPaths);
      }
    });
  }
}
