/**
 * DF2/DF3 (PROMPT 129) — infraestructura de agentes de monitoreo (SGC, PROMPT 128).
 * Espejo de solo lectura (+ 2 RPCs de decisión) de `sql/2026-11-01-df2-agentes.sql`
 * y `sql/2026-11-01-df3-agentes-aprobaciones-cronista.sql`, ya desplegados al
 * Supabase de dev. RLS: `sgc.is_admin() or sgc.es_tecnologia()`.
 */
// ED15 — claves nuevas de los agentes de Raykler (SGC 162-F8: ámbito flota / inventario).
// OJO: el servidor puede añadir claves sin que la app se actualice → "| string" mantiene
// el tipo abierto (nunca lanzar ante una clave desconocida).
export type AgenteClave =
  | 'vigia' | 'capataz' | 'soporte' | 'auditor' | 'escriba' | 'cronista'
  | 'pendientes' | 'ingeniero' | 'guardian'
  | 'vigia_flota' | 'auditor_combustible' | 'vigia_almacen' | 'conciliador_odoo' | 'resumen_raykler'
  | (string & {});
export type AgenteAmbito = 'sistema' | 'flota' | 'inventario' | (string & {});
export type AgenteEventoEstado = 'observando' | 'trabajando' | 'esperando_ok' | 'error' | 'inactivo';
export type AgenteHallazgoEstado = 'abierto' | 'en_progreso' | 'resuelto' | 'descartado';
export type AgenteAprobacionEstado = 'pendiente' | 'aprobada' | 'ajuste' | 'descartada';

export interface Agente {
  id: string;
  clave: AgenteClave;
  nombre: string;
  rol: string;
  nivel_max: 1 | 2 | 3;
  activo: boolean;
  /** ED15 — ámbito del agente (la RLS lo usa: flota/inventario los ve su jefe, no solo admin). */
  ambito?: AgenteAmbito | null;
}

export interface AgenteEvento {
  id: string;
  agente_id: string;
  tipo: string;
  estado: AgenteEventoEstado;
  resumen: string | null;
  creado_en: string;
}

export interface AgenteHallazgo {
  id: string;
  agente_id: string;
  severidad: 'baja' | 'media' | 'alta' | 'critica';
  titulo: string;
  detalle: string | null;
  origen: string | null;
  /** EG9 — ruta WEB de la pantalla del hallazgo (la app la traduce con `rutaApp`); ausente en filas viejas. */
  ruta?: string | null;
  estado: AgenteHallazgoEstado;
  creado_en: string;
}

export interface AgenteAccion {
  id: string;
  agente_id: string;
  que_hizo: string;
  resultado: string | null;
  reversible: boolean;
  deshecha_en: string | null;
  creado_en: string;
}

/**
 * EB F5 — tarea del Ingeniero (agente de código). Solo lectura en la app: RLS `is_admin()`,
 * por eso un no-admin recibe [] aunque llegue por URL. Estados/columnas de `sgc.agente_ingeniero_tareas`.
 */
export type IngenieroEstado =
  | 'nueva' | 'analizando' | 'plan_listo' | 'en_codigo' | 'en_revision' | 'en_dev' | 'en_prod'
  | 'rechazada' | 'necesita_humano' | 'revertida' | 'propuesta'
  | (string & {}); // ED19/162-F13 — tolerar estados nuevos del servidor

/** ED19 — origen de la tarea (xaviel = asignada en español desde la web; 162-F13). Abierto. */
export type IngenieroOrigen = 'reporte_usuario' | 'crash_app' | 'error_web' | 'barrido' | 'xaviel' | (string & {});

const ETIQUETA_ESTADO_TAREA: Record<string, string> = {
  nueva: 'Nueva', analizando: 'Analizando', plan_listo: 'Plan listo', en_codigo: 'Escribiendo código',
  en_revision: 'En revisión del Guardián', en_dev: 'En pruebas (dev)', en_prod: 'En producción',
  rechazada: 'Rechazada', necesita_humano: 'Necesita a una persona', revertida: 'Revertida', propuesta: 'Propuesta',
};

/** Etiqueta (clave i18n) del estado; un estado desconocido se devuelve tal cual, sin lanzar. */
export function etiquetaEstadoTarea(estado: string | null | undefined): string {
  const e = String(estado ?? '');
  return ETIQUETA_ESTADO_TAREA[e] ?? e;
}

const ORIGEN_LABEL: Record<string, string> = {
  reporte_usuario: 'Reporte de usuario', crash_app: 'Error de la app', error_web: 'Error de la web',
  barrido: 'Barrido', xaviel: 'Tarea de Xaviel',
};

/** Etiqueta (clave i18n) del origen; desconocido → tal cual. */
export function etiquetaOrigenTarea(origen: string | null | undefined): string {
  const o = String(origen ?? '');
  return ORIGEN_LABEL[o] ?? o;
}

export interface IngenieroTarea {
  id: string;
  titulo: string;
  estado: IngenieroEstado;
  repo: 'sgc' | 'csd-app';
  origen?: IngenieroOrigen | null;
  severidad: 'baja' | 'media' | 'alta' | 'critica';
  zona_roja: boolean;
  pr_url: string | null;
  motivo: string | null;
  updated_at: string;
}

export interface AgenteAprobacion {
  id: string;
  agente_id: string | null;
  propuesta: string;
  rama: string | null;
  pr_url: string | null;
  pruebas_resultado: Record<string, unknown> | null;
  estado: AgenteAprobacionEstado;
  decidida_en: string | null;
  creado_en: string;
}

export interface AgenteInformeDiario {
  id: string;
  fecha: string;
  contenido_md: string;
  enviado_en: string | null;
  creado_en: string;
}
