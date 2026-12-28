/** Z10 — etiqueta corta del vehículo con año ("Izuzu D-Max 2023"). */
export function vehiculoLabel(
  v: { marca?: string | null; modelo?: string | null; anio?: number | null } | null | undefined,
): string {
  if (!v) return '';
  const partes = [v.marca?.trim(), v.modelo?.trim(), v.anio ? String(v.anio) : null].filter(Boolean);
  return partes.join(' ');
}

/**
 * AT9/BV2 — identificación homologada del vehículo. Si Raykler le puso un **alias**
 * (nombre legible, BV2), manda: `Alias · Placa` (Eduardo: "por placa no sé cuál es
 * cuál"). Sin alias, cae a `Marca Modelo · Color · Placa`. Omite con elegancia lo que
 * falte. `alias` es opcional en la fuente: si el select/RPC no lo trae, se ignora.
 */
export function vehiculoIdentidad(
  v: { alias?: string | null; marca?: string | null; modelo?: string | null; color?: string | null; placa?: string | null } | null | undefined,
): string {
  if (!v) return '';
  const placa = v.placa?.trim() || null;
  const alias = v.alias?.trim() || null;
  if (alias) return [alias, placa].filter(Boolean).join(' · ');
  const mm = [v.marca?.trim(), v.modelo?.trim()].filter(Boolean).join(' ');
  const partes = [mm || null, v.color?.trim() || null, placa].filter(Boolean);
  return partes.join(' · ');
}

export type CombustibleNivel = 'E' | '1/4' | '1/2' | '3/4' | 'F';
/**
 * V5 — ÚNICA lista de niveles de combustible de la app (pre-uso, reporte
 * semanal, recibir/devolver y combustible). Incluye "E" (reserva) y usa "F"
 * (lleno). El histórico guardado como 'Lleno' se sigue leyendo bien (ver
 * `nivelCombustibleLabel`).
 */
export const NIVELES_COMBUSTIBLE: CombustibleNivel[] = ['E', '1/4', '1/2', '3/4', 'F'];
/** V5 — leyenda única del selector de nivel. */
export const NIVEL_COMBUSTIBLE_AYUDA = 'E = reserva · F = lleno';
/** V5 — normaliza un nivel guardado para mostrarlo (histórico 'Lleno' → 'F'). */
export function nivelCombustibleLabel(v: string | null | undefined): string {
  if (!v) return '—';
  return v === 'Lleno' ? 'F' : v;
}

export type EntregaTipo = 'recepcion' | 'devolucion';

/** The 6 mandatory guided shots for a vehicle checklist (VEH-01). */
export const FOTOS_REQUERIDAS = [
  { slot: 'frente', label: 'Frente', hint: '🚙' },
  { slot: 'atras', label: 'Atrás', hint: '🚙' },
  { slot: 'lado_izq', label: 'Lado izquierdo', hint: '🚙' },
  { slot: 'lado_der', label: 'Lado derecho', hint: '🚙' },
  { slot: 'tablero', label: 'Tablero (con km)', hint: '🎛️' },
  { slot: 'combustible', label: 'Nivel de combustible', hint: '⛽' },
] as const;

/** Damage zones that map to the vehicle silhouette. */
export const ZONAS_DANO = [
  { zona: 'frente', label: 'Frente' },
  { zona: 'atras', label: 'Atrás' },
  { zona: 'lado_izq', label: 'Lado izq.' },
  { zona: 'lado_der', label: 'Lado der.' },
  { zona: 'techo', label: 'Techo' },
  { zona: 'interior', label: 'Interior' },
  { zona: 'cristales', label: 'Cristales' },
  { zona: 'gomas', label: 'Gomas' },
] as const;

/** Extended vehicle header for pre-use (blocks + maintenance line). */
export interface VehiculoDetalle {
  id: string;
  placa: string;
  marca: string;
  modelo: string;
  alias?: string | null; // BV2 — nombre legible del vehículo (Raykler); manda en vehiculoIdentidad
  color?: string | null; // AT9
  anio?: number | null; // Z10
  tipo: string;
  /** Z15 — uso del vehículo (obra/administrativo) para el pre-uso reducido. */
  uso?: string | null;
  /** AA18 — medida de uso: 'km' (default) o 'horas' (horómetro/maquinaria). */
  medida_uso?: string | null;
  kilometraje: number;
  vencimiento_matricula: string | null;
  vencimiento_seguro: string | null;
  km_ultimo_mantenimiento: number | null;
  intervalo_mantenimiento_km: number | null;
  intervalo_mantenimiento_horas?: number | null;
  /** EN2 — columna del servidor; el helper la recibe como `proximo_objetivo`. */
  proximo_mantenimiento_objetivo?: number | null;
  proximo_objetivo?: number | null;
  /** EN2 — topes del aviso (flota_config), para `estadoMantenimiento`. */
  topes?: { km: number; horas: number };
  /** S20 — rendimiento de referencia definido por el usuario (esperado). */
  rendimiento_esperado_km_gal?: number | null;
}

export interface VehiculoACargo {
  entrega_id: string;
  vehiculo_id: string;
  placa: string;
  marca: string;
  modelo: string;
  alias?: string | null; // BV2 — nombre legible del vehículo (Raykler); manda en vehiculoIdentidad
  color?: string | null; // AT9
  anio?: number | null; // Z10
  km: number;
  desde: string;
}

export interface VehiculoPorRecibir {
  vehiculo_id: string;
  placa: string;
  marca: string;
  modelo: string;
  alias?: string | null; // BV2 — nombre legible del vehículo (Raykler); manda en vehiculoIdentidad
  color?: string | null; // AT9
  anio?: number | null; // Z10
  km: number;
}

export interface PendientesTransporte {
  a_cargo: VehiculoACargo[];
  por_recibir: VehiculoPorRecibir[];
}

/** A vehicle available for self-assignment (estado disponible). */
export interface VehiculoDisponible {
  vehiculo_id: string;
  placa: string;
  marca: string;
  modelo: string;
  alias?: string | null; // BV2 — nombre legible del vehículo (Raykler); manda en vehiculoIdentidad
  color?: string | null; // AT9
  anio?: number | null; // Z10
  tipo: string;
  /** AC14/AC5 — 'km' | 'horas'. 'horas' identifica al telehandler (plantilla y
   *  día de reporte propios). */
  medida_uso?: string | null;
  km: number;
  /** U6 — path de la 1ª foto en el bucket `vehiculos` (o null). */
  foto_path?: string | null;
  /** W7 — dato de prueba (solo visible para admins; RLS lo oculta a los demás). */
  es_prueba?: boolean;
}

/** An active self/admin assignment from sgc.vehiculo_asignaciones. */
export interface MiAsignacion {
  asignacion_id: string;
  vehiculo_id: string;
  placa: string;
  marca: string;
  modelo: string;
  alias?: string | null; // BV2 — nombre legible del vehículo (Raykler); manda en vehiculoIdentidad
  color?: string | null; // AT9
  anio?: number | null; // Z10
  tipo: string;
  km: number;
  desde: string;
  origen: string;
}

/** Result of asignarme_vehiculo() — enough to chain into the recepción flow. */
export interface AsignacionResultado {
  asignacion_id: string;
  vehiculo_id: string;
  conductor_id: string | null;
  placa: string;
  marca: string;
  modelo: string;
  alias?: string | null; // BV2 — nombre legible del vehículo (Raykler); manda en vehiculoIdentidad
  color?: string | null; // AT9
  tipo: string;
  kilometraje: number;
  vencimiento_matricula: string | null;
  vencimiento_seguro: string | null;
  proximo_mantenimiento_km: number | null;
}

/** Aggregated vehicle stats for the read-only profile (v_vehiculo_stats, R4). */
export interface VehiculoStats {
  vehiculo_id: string;
  placa: string;
  km_actual: number | null;
  combustible_echadas: number;
  combustible_galones: number | null;
  combustible_monto: number | null;
  rendimiento_promedio: number | null;
  costo_por_km_promedio: number | null;
  ultima_echada: string | null;
  checklists_total: number;
  checklists_bloqueos: number;
  ultimo_checklist: string | null;
  mantenimientos_total: number;
  ultimo_mantenimiento: string | null;
  km_ultimo_mantenimiento: number | null;
  proximo_mantenimiento_km: number | null;
  asignaciones_activas: number;
  ultima_actividad: string | null;
}

/** A damage entry captured in the checklist (photo blob held until sync). */
export interface DanoCaptura {
  zona: string;
  descripcion: string;
}

export interface ConduceItem {
  detalle_id: string;
  articulo: string;
  unidad: string;
  cantidad: number;
  /** AF16 — artículo de alto valor / entrega en mano (destacar + no auto-recepción). */
  entregaEnMano?: boolean;
}

export interface Conduce {
  id: string;
  /** Z20 — referencia corta legible derivada del id (no hay nº propio en BD). */
  codigo: string;
  fecha: string;
  /** Z20 — fecha y hora de creación del conduce (created_at). */
  creado_en: string | null;
  /** Z20 — quién creó/despachó el conduce. */
  creador: string | null;
  estado: string;
  destino: string | null; // proyecto destino
  bodega: string | null; // almacén de origen
  /** Z20 — observaciones/motivo del despacho. */
  observaciones: string | null;
  /** Z20 — foto de evidencia del despacho (bucket inventario), si la hay. */
  foto_path: string | null;
  items: ConduceItem[];
}

/** W3 — recepción de vehículo aún abierta (entrega_abierta_de). */
export interface EntregaAbierta {
  entrega_id: string;
  conductor_usuario_id: string | null;
  conductor: string;
  desde: string;
  km: number | null;
  /** true si la recepción abierta es del usuario actual. */
  es_mia: boolean;
}

export interface RutaHoy {
  id: string;
  origen: string;
  destino: string;
  estado: string;
  fecha: string;
  /** AK22 — fecha y hora en que se planificó/creó la ruta (rutas.created_at). */
  creado_en?: string | null;
  /** W4 — notas de la ruta (se capturaban pero no se mostraban). */
  notas?: string | null;
  /** Y4 — instante del TAP en "Iniciar" (para el contador en vivo). */
  iniciada_at?: string | null;
  /** Y4 — instante del TAP en "Completar" (duración real = fin − inicio). */
  finalizada_at?: string | null;
  /** AV13 — última modificación relevante (cambio de destino). Null = nunca. */
  modificada_at?: string | null;
  /** Y4 — estimación del maps al crear la ruta (min), para "real vs estimado". */
  tiempo_estimado_min?: number | null;
  /** AG11 — vehículo de la ruta (para etiquetar la posición y reanudar tracking). */
  vehiculo_id?: string | null;
  placa?: string | null;
}
