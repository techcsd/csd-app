// EK2 — calendario (app). Capas: google (espejo de solo lectura del Google Calendar de la
// persona), sgc (reuniones, fechas límite, mantenimientos, vencimientos) y agente
// (recordatorios/entregables). Contrato: `calendario_mis_eventos(p_desde, p_hasta)` del 174.

export type CapaCalendario = 'google' | 'sgc' | 'agente';
export type EstadoCuentaCalendario = 'conectado' | 'no_empresa' | 'sin_permiso' | 'error' | 'desconocido';

export interface EventoCalendario {
  id: string;
  capa: CapaCalendario;
  titulo: string;
  inicio: string; // ISO
  fin: string | null;
  todo_dia: boolean;
  lugar: string | null;
  meet_url: string | null;
  /** Ruta interna de la app (capa sgc/agente). */
  ruta: string | null;
  /** Evento privado de Google: solo «Ocupado». */
  privado: boolean;
  asistentes: number;
  organizador: string | null;
}

export interface CuentaCalendario {
  estado: EstadoCuentaCalendario;
  ultimo_sync: string | null;
}

export interface RespuestaCalendario {
  eventos: EventoCalendario[];
  cuenta: CuentaCalendario;
}

type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const s = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

/** `ref_tabla`/`ref_id` de `calendario_mis_eventos` → pantalla de la app (null = sin detalle propio). */
export function rutaDeReferencia(tabla: string | null, id: string | null): string | null {
  if (!tabla || !id) return null;
  if (tabla === 'reuniones') return `/reuniones/${id}`;
  if (tabla === 'tareas') return '/tareas';
  if (tabla === 'vehiculos') return `/transporte/vehiculo/${id}`;
  if (tabla === 'agente_recordatorios' || tabla === 'agente_entregas') return '/mi-agente';
  return null;
}

export function normalizarEvento(raw: unknown): EventoCalendario {
  const e = o(raw);
  const capa = ['google', 'sgc', 'agente'].includes(String(e['capa'])) ? (String(e['capa']) as CapaCalendario) : 'sgc';
  const privado = e['privado'] === true;
  return {
    id: String(e['id'] ?? ''),
    capa,
    titulo: privado ? 'Ocupado' : String(e['titulo'] ?? e['titulo_evento'] ?? ''),
    inicio: String(e['inicio'] ?? ''),
    fin: s(e['fin']),
    todo_dia: e['todo_el_dia'] === true || e['todo_dia'] === true,
    lugar: privado ? null : s(e['lugar']),
    meet_url: privado ? null : s(e['meet_url'] ?? e['enlace_meet'] ?? e['enlace']),
    ruta: s(e['ruta']) ?? rutaDeReferencia(s(e['ref_tabla']), s(e['ref_id'])),
    privado,
    asistentes: Array.isArray(e['asistentes']) ? (e['asistentes'] as unknown[]).length : Number(e['asistentes'] ?? 0),
    organizador: privado ? null : s(e['organizador']),
  };
}

/** Acepta la forma `[eventos]` o `{ eventos, cuenta }`. */
export function normalizarRespuesta(raw: unknown): RespuestaCalendario {
  const lista = Array.isArray(raw) ? raw : Array.isArray(o(raw)['eventos']) ? (o(raw)['eventos'] as unknown[]) : [];
  const c = o(o(raw)['cuenta']);
  const estado = ['conectado', 'no_empresa', 'sin_permiso', 'error'].includes(String(c['estado']))
    ? (String(c['estado']) as EstadoCuentaCalendario)
    : 'desconocido';
  return {
    eventos: lista.map(normalizarEvento).filter((e) => e.id && e.inicio),
    cuenta: { estado, ultimo_sync: s(c['ultimo_sync']) },
  };
}

/** YYYY-MM-DD en hora local (clave de agrupación por día). */
export function claveDia(iso: string): string {
  const d = new Date(iso);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function agruparPorDia(eventos: EventoCalendario[]): { dia: string; eventos: EventoCalendario[] }[] {
  const mapa = new Map<string, EventoCalendario[]>();
  for (const e of [...eventos].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    const k = claveDia(e.inicio);
    const l = mapa.get(k) ?? [];
    l.push(e);
    mapa.set(k, l);
  }
  return [...mapa.entries()].map(([dia, eventos]) => ({ dia, eventos }));
}
