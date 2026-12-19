import Dexie, { Table } from 'dexie';
import { signal } from '@angular/core';
import { SyncState } from '../../shared/ui/sync-badge/sync-badge';
import { environment } from '../../../environments/environment';
import type { GrabacionLocal, ParteWeb } from '../models/grabacion-reunion.model';

/** Cached catalogue (materiales, vehículos, proyectos, actividades…). */
export interface CatalogoEntry {
  tipo: string;
  data: unknown;
  fetched_at: number;
}

/**
 * A photo waiting to be uploaded, tied to an outbox op + target slot.
 *
 * iOS/WebKit corrupts/fails on `Blob`/`File` stored directly in IndexedDB
 * ("Error preparing Blob/File data to be stored in object store"), so we
 * persist the raw bytes as `ArrayBuffer` + the MIME `type` and rebuild the
 * Blob on read. `blob` is kept optional only for legacy rows written before
 * this fix (read path falls back to it).
 */
export interface FotoPendiente {
  id: string;
  op_id: string;
  bucket: string;
  /** Storage object path to upload to, e.g. `{op_id}/frente.jpg`. */
  path: string;
  /** Which payload field the resulting path should be injected into. */
  slot: string;
  /** Raw bytes (WebKit-safe). */
  data?: ArrayBuffer;
  /** MIME type to rebuild the Blob (e.g. image/jpeg). */
  type?: string;
  /** Legacy: some old rows may still hold a Blob directly. */
  blob?: Blob;
}

/**
 * One queued write. The payload is the RPC parameter object; photo paths are
 * spliced in by the op handler after upload. `id` is a client UUID so a
 * re-sent op is idempotent server-side (TRD §2).
 */
export interface OutboxOp {
  id: string;
  tipo_op: string;
  payload: Record<string, unknown>;
  estado: SyncState;
  intentos: number;
  proximo_intento: number;
  error_msg?: string;
  /** P5 — familia de la causa del último fallo (para traducir a español). */
  error_kind?: string;
  /** BG1 — SQLSTATE crudo del último fallo (42501 RLS, 23514 check, 22001 varchar,
   *  22023 dato tipado…). La categoría del outbox (transitorio/dato/sistema) se
   *  deriva del CÓDIGO, no del texto. Vacío para fallos de red/transitorios. */
  error_code?: string;
  /** BC3 — campo señalado por el servidor (error tipado 22023 {campo, motivo}) para
   *  marcarlo al corregir. Vacío si el error no especificó un campo. */
  error_campo?: string;
  /** BC3 — motivo estable del rechazo del campo (requerido | formato_invalido |
   *  no_existe | fuera_de_rango | duplicado | requerida_para_completar). */
  error_motivo?: string;
  /** P5 — true si el error es permanente (no se reencola en "reintentar todo"). */
  permanente?: boolean;
  /** BG1 — ya se reportó a Tecnología (telemetría `reportar_outbox_atascado`) como
   *  atascado de categoría 'sistema'. Evita re-reportar en cada tick (el RPC es
   *  idempotente igualmente, pero esto ahorra la llamada de red). */
  reportado_sistema?: boolean;
  /** CC7 — id de la fila de `outbox_atascados` en el servidor (lo devuelve
   *  `reportar_outbox_atascado`). Enlaza la evidencia (payload+fotos) que sube la app
   *  con la ficha que ve Tecnología en la web. */
  atascado_id?: string;
  /** CC7 — ya se subió la evidencia (payload legible + fotos) al bucket privado
   *  `outbox-atascados` y se registró en `outbox_atascado_evidencia`. Idempotente. */
  evidencia_subida?: boolean;
  /** BI7 — nº de fotos/adjuntos que la captura declaró al encolar. En el envío se
   *  compara contra los que realmente subieron: si faltan (pérdida post-encolado en
   *  Dexie), NO se envía la bitácora incompleta en silencio — se marca error visible. */
  fotos_declaradas?: number;
  capturado_en: string;
  created_local: number;
}

/** A half-filled wizard (bitácora, checklist…) recoverable after a crash/leave.
 *  `tipo`/`etiqueta`/`ruta` power the "Documentación en proceso" list + resume. */
export interface Borrador {
  clave: string;
  data: unknown;
  updated_at: number;
  /** Short kind, e.g. 'checklist', 'conductor', 'vehiculo', 'parte'. */
  tipo?: string;
  /** Human label for the list, e.g. "Pre-uso · ABC-123". */
  etiqueta?: string;
  /** Route to resume the draft. */
  ruta?: string;
}

/** Local copy of what was sent, for offline "Mis partes / Mis solicitudes". */
export interface RegistroLocal {
  id: string;
  tipo_op: string;
  resumen: unknown;
  estado: SyncState;
  created_local: number;
}

/**
 * M1 — a photo belonging to an in-progress draft (e.g. the pre-uso wizard),
 * persisted so it survives an OS process kill (MIUI/low-mem) and can be
 * rehydrated when the user reopens the app. Same WebKit-safe rule as
 * `fotos_pendientes`: store raw bytes as `ArrayBuffer` + MIME, rebuild the Blob
 * on read. Keyed by `${clave}::${slot}`; `clave` matches the borrador row so
 * both are cleared together on submit/discard.
 */
export interface BorradorFoto {
  /** `${clave}::${slot}` — unique per draft+slot. */
  id: string;
  /** Draft key (matches the borradores row). Indexed for bulk clear. */
  clave: string;
  /** Slot within the draft, e.g. 'frente', 'item:<id>', 'firma'. */
  slot: string;
  /** Raw bytes (WebKit-safe). */
  data: ArrayBuffer;
  /** MIME type to rebuild the Blob (e.g. image/jpeg). */
  type: string;
}

/**
 * AU7 — un punto GPS en el BUFFER OFFLINE de posiciones (tipo Google Timeline). La
 * captura NUNCA depende de la red: cada fix se persiste aquí (IndexedDB) y se sube
 * por batch cuando hay conexión (registrar_posiciones, que acepta timestamps viejos
 * y re-consolida el recorrido del día). `seq` es autoincremental → FIFO por orden de
 * captura; se purga tras subir y por antigüedad (buffer de ~7 días).
 */
export interface PosicionBuffer {
  seq?: number;
  lat: number;
  lng: number;
  precision: number | null;
  bateria: number | null;
  capturado_en: string;
  vehiculo_id: string | null;
  ruta_id: string | null;
}

/**
 * EK1g — recordatorio del agente personal guardado EN EL TELÉFONO: lo que se creó sin señal
 * (hasta que sincroniza) y lo ya agendado como notificación local de respaldo, para poder
 * cancelarla si se marca hecho desde otro dispositivo.
 */
export interface RecordatorioLocal {
  id: string;
  texto: string;
  cuando: string; // ISO
  estado: 'pendiente' | 'hecho' | 'cancelado';
  /** Id numérico de la notificación local agendada (null = no agendada). */
  notif_id: number | null;
  sincronizado: boolean;
  /** Id que le dio el servidor (agente_recordatorio_crear no acepta id de cliente). */
  server_id?: string | null;
}

/** EK2 — evento del calendario en caché offline (lo que devolvió calendario_mis_eventos). */
export interface EventoCache {
  id: string;
  inicio: string; // ISO
  fin: string | null;
  data: unknown;
}

export class AppDb extends Dexie {
  catalogos!: Table<CatalogoEntry, string>;
  outbox!: Table<OutboxOp, string>;
  fotos_pendientes!: Table<FotoPendiente, string>;
  borradores!: Table<Borrador, string>;
  mis_registros!: Table<RegistroLocal, string>;
  borrador_fotos!: Table<BorradorFoto, string>;
  posiciones!: Table<PosicionBuffer, number>;
  grabaciones_reunion!: Table<GrabacionLocal, string>;
  partes_web!: Table<ParteWeb, string>;
  recordatorios_locales!: Table<RecordatorioLocal, string>;
  calendario_cache!: Table<EventoCache, string>;

  constructor() {
    // BU1 F1.3 — base separada por entorno: dev usa `csd-dev` para que instalar prod
    // y dev en el mismo navegador no mezcle caché ni outbox. PROD conserva el nombre
    // histórico `csd-app` (renombrarlo orfanaría el outbox/borradores ya en disco de
    // la flota — capturas offline sin sincronizar; el contrato offline-first manda).
    super(environment.entorno === 'dev' ? 'csd-dev' : 'csd-app');
    this.version(1).stores({
      catalogos: 'tipo, fetched_at',
      outbox: 'id, estado, created_local',
      fotos_pendientes: 'id, op_id',
      borradores: 'clave, updated_at',
      mis_registros: 'id, tipo_op, created_local',
    });
    // v2 (M1) — fotos de borrador para recuperar el pre-uso tras un kill del SO.
    this.version(2).stores({
      borrador_fotos: 'id, clave',
    });
    // v3 (AU7) — buffer offline de posiciones GPS (FIFO por seq + purga por fecha).
    this.version(3).stores({
      posiciones: '++seq, capturado_en',
    });
    // v4 (EJ4) — grabadora de reuniones: la grabación en curso/pendiente de subir y, en la PWA
    // (sin carpeta nativa), los trozos de audio. Aditivo: no toca ninguna tabla anterior.
    this.version(4).stores({
      grabaciones_reunion: 'id, estado, inicio',
      partes_web: 'id, grabacion_id',
    });
    // v5 (EK1/EK2) — recordatorios del agente (respaldo local + notificación sin señal) y caché
    // offline del calendario. Aditivo.
    this.version(5).stores({
      recordatorios_locales: 'id, cuando, estado',
      calendario_cache: 'id, inicio',
    });
  }
}

/** Single shared instance. */
export const db = new AppDb();

/**
 * DU2d — IndexedDB de WebKit a veces queda inutilizable ("An internal error was
 * encountered in the Indexed Database server", iPhone 20-21-nov-2026). Abrimos Dexie
 * al cargar, reintentamos UNA vez y, si sigue fallando, la app abre en modo "sin cola
 * local" (los envíos offline no se guardan) con un banner, en vez de quedar en blanco.
 */
export const almacenamientoRoto = signal(false);
(async () => {
  for (let intento = 0; intento < 2; intento++) {
    try {
      await db.open();
      return;
    } catch {
      try {
        db.close();
      } catch {
        /* best-effort */
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  almacenamientoRoto.set(true);
})();

/**
 * DU1 — ops del outbox de un `tipo_op`. `tipo_op` NO está indexado en `outbox`
 * (solo `id, estado, created_local`): `db.outbox.where('tipo_op')` lanza
 * `KeyPath tipo_op on object store outbox is not indexed` (regresión 2.71.x que
 * dejó Conteo sin llegar a "ok"). Scan + filter; NO subimos la versión del esquema
 * (migrar IndexedDB en iPhones con base dañada es justo el riesgo a evitar).
 * Nunca lanza: si IndexedDB falla devuelve [] (la cola local queda inerte, no la app).
 */
export async function outboxPorTipo(tipo: string): Promise<OutboxOp[]> {
  try {
    return (await db.outbox.toArray()).filter((o) => o.tipo_op === tipo);
  } catch {
    return [];
  }
}
