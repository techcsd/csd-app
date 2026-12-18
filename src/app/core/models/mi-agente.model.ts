// EK1/EK4 — modelos de «Mi agente» (agente personal por rol). El contrato real lo define
// la migración 174 del SGC (`agente_mi_panel()` etc.). Mientras no esté desplegada la app
// NO se rompe: cada forma se lee con normalizadores tolerantes (`normalizarPanel`) y cada
// RPC ausente se reporta como «no disponible» (nunca como «no tienes nada» — BL2).

export type RecordatorioEstado = 'pendiente' | 'enviado' | 'pospuesto' | 'hecho' | 'cancelado';
export type RecordatorioOrigen = 'usuario' | 'agente' | 'entregable' | 'calendario';
export type EntregaEstado = 'pendiente' | 'entregado' | 'atrasado' | 'exento';
export type SolicitudEstado = 'abierta' | 'respondida_auto' | 'respondida' | 'vencida' | 'cancelada';
export type InformeTipo = 'dia' | 'semana' | 'equipo' | 'manana';

export interface RepetirRegla {
  tipo: 'diaria' | 'semanal';
  dias?: number[];
}

export interface AgenteRecordatorio {
  id: string;
  texto: string;
  cuando: string; // ISO
  repetir: RepetirRegla | null;
  origen: RecordatorioOrigen;
  estado: RecordatorioEstado;
  /** Solo en el teléfono: ¿ya se agendó la notificación local de respaldo? */
  local?: boolean;
}

export interface AgenteEntrega {
  id: string;
  nombre: string;
  estado: EntregaEstado;
  /** Fecha/hora límite (ISO) del periodo en curso. */
  limite: string | null;
  entregado_at: string | null;
  /** «Ya lo entregué» está permitido (detector `manual`). */
  manual: boolean;
  frecuencia: string | null;
}

export interface AgenteSolicitud {
  id: string;
  de_nombre: string | null;
  para_nombre: string | null;
  /** 'entrante' = me preguntaron a mí; 'saliente' = yo pregunté. */
  direccion: 'entrante' | 'saliente';
  pregunta: string;
  respuesta: string | null;
  estado: SolicitudEstado;
  created_at: string;
}

export interface AgenteInforme {
  id: string;
  tipo: InformeTipo;
  periodo: string | null;
  contenido_md: string;
  pdf_path: string | null;
  enviado_at: string | null;
}

export interface AgenteHoyItem {
  id: string;
  titulo: string;
  inicio: string | null; // ISO
  capa: 'google' | 'sgc' | 'agente';
  ruta: string | null;
}

export interface AgenteBorrador {
  id: string;
  titulo: string;
  tipo: string;
  ruta: string | null; // /borrador/:id
}

export interface AgenteAhora {
  titulo: string;
  detalle: string | null;
  recordatorio_id: string | null;
  entrega_id: string | null;
}

export interface AgenteAjustes {
  pausado: boolean;
  silencio_desde: string; // HH:mm
  silencio_hasta: string; // HH:mm
  silencio_domingo: boolean;
  hora_reportes: string | null;
  avisos_mensajes_en: 'chat' | 'app' | 'ambas';
  canales: { push: boolean; correo: boolean };
  recordar_eventos_min: number;
}

export interface AgenteMiembroEquipo {
  usuario_id: string;
  nombre: string;
  entregadas: number;
  pendientes: number;
  atrasadas: number;
}

export interface AgentePanel {
  activo: boolean;
  ahora: AgenteAhora | null;
  hoy: AgenteHoyItem[];
  para_ok: AgenteBorrador[];
  entregables: AgenteEntrega[];
  solicitudes: AgenteSolicitud[];
  recordatorios: AgenteRecordatorio[];
  informes: AgenteInforme[];
  ajustes: AgenteAjustes;
  es_jefe: boolean;
}

export interface MiEquipo {
  miembros: AgenteMiembroEquipo[];
  preguntas_sin_respuesta: number;
}

export const AJUSTES_DEFECTO: AgenteAjustes = {
  pausado: false,
  silencio_desde: '19:00',
  silencio_hasta: '06:30',
  silencio_domingo: true,
  hora_reportes: null,
  avisos_mensajes_en: 'chat',
  canales: { push: true, correo: false },
  recordar_eventos_min: 15,
};

// ── Normalizadores tolerantes ─────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : v == null ? d : String(v));
const strN = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export function normalizarRecordatorio(o: Obj): AgenteRecordatorio {
  const rep = obj(o['repetir']);
  const tipo = rep['tipo'] === 'diaria' || rep['tipo'] === 'semanal' ? (rep['tipo'] as 'diaria' | 'semanal') : null;
  return {
    id: str(o['id']),
    texto: str(o['texto']),
    cuando: str(o['cuando']),
    repetir: tipo ? { tipo, dias: Array.isArray(rep['dias']) ? (rep['dias'] as number[]) : undefined } : null,
    origen: (str(o['origen'], 'usuario') as RecordatorioOrigen),
    estado: (str(o['estado'], 'pendiente') as RecordatorioEstado),
  };
}

export function normalizarEntrega(o: Obj): AgenteEntrega {
  return {
    id: str(o['id']),
    nombre: str(o['nombre']),
    estado: (str(o['estado'], 'pendiente') as EntregaEstado),
    limite: strN(o['limite'] ?? o['limite_at']),
    entregado_at: strN(o['entregado_at']),
    manual: o['manual'] === true || o['detector'] === 'manual',
    frecuencia: strN(o['frecuencia']),
  };
}

export function normalizarSolicitud(o: Obj): AgenteSolicitud {
  return {
    id: str(o['id']),
    de_nombre: strN(o['de_nombre']),
    para_nombre: strN(o['para_nombre']),
    direccion: o['direccion'] === 'saliente' ? 'saliente' : 'entrante',
    pregunta: str(o['pregunta']),
    respuesta: strN(o['respuesta']),
    estado: (str(o['estado'], 'abierta') as SolicitudEstado),
    created_at: str(o['created_at']),
  };
}

export function normalizarInforme(o: Obj): AgenteInforme {
  return {
    id: str(o['id']),
    tipo: (str(o['tipo'], 'dia') as InformeTipo),
    periodo: strN(o['periodo']),
    contenido_md: str(o['contenido_md']),
    pdf_path: strN(o['pdf_path']),
    enviado_at: strN(o['enviado_at']),
  };
}

export function normalizarAjustes(v: unknown): AgenteAjustes {
  const o = obj(v);
  const can = obj(o['canales']);
  const av = str(o['avisos_mensajes_en'], 'chat');
  return {
    pausado: o['pausado'] === true,
    silencio_desde: str(o['silencio_desde'], AJUSTES_DEFECTO.silencio_desde),
    silencio_hasta: str(o['silencio_hasta'], AJUSTES_DEFECTO.silencio_hasta),
    silencio_domingo: o['silencio_domingo'] !== false,
    hora_reportes: strN(o['hora_reportes']),
    avisos_mensajes_en: av === 'app' || av === 'ambas' ? av : 'chat',
    canales: { push: can['push'] !== false, correo: can['correo'] === true },
    recordar_eventos_min: typeof o['recordar_eventos_min'] === 'number' ? (o['recordar_eventos_min'] as number) : 15,
  };
}

export function normalizarPanel(raw: unknown): AgentePanel {
  const o = obj(raw);
  const ahoraO = obj(o['ahora']);
  return {
    activo: o['activo'] !== false,
    ahora: ahoraO['titulo']
      ? {
          titulo: str(ahoraO['titulo']),
          detalle: strN(ahoraO['detalle']),
          recordatorio_id: strN(ahoraO['recordatorio_id']),
          entrega_id: strN(ahoraO['entrega_id']),
        }
      : null,
    hoy: arr(o['hoy']).map((h) => ({
      id: str(h['id']),
      titulo: str(h['titulo']),
      inicio: strN(h['inicio']),
      capa: (['google', 'sgc', 'agente'].includes(str(h['capa'])) ? str(h['capa']) : 'sgc') as AgenteHoyItem['capa'],
      ruta: strN(h['ruta']),
    })),
    para_ok: arr(o['para_ok']).map((b) => ({ id: str(b['id']), titulo: str(b['titulo']), tipo: str(b['tipo']), ruta: strN(b['ruta']) })),
    entregables: arr(o['entregables']).map(normalizarEntrega),
    solicitudes: arr(o['solicitudes']).map(normalizarSolicitud),
    recordatorios: arr(o['recordatorios']).map(normalizarRecordatorio),
    informes: arr(o['informes']).map(normalizarInforme),
    ajustes: normalizarAjustes(o['ajustes']),
    es_jefe: o['es_jefe'] === true,
  };
}

export function normalizarEquipo(raw: unknown): MiEquipo {
  const o = obj(raw);
  return {
    miembros: arr(o['miembros']).map((m) => ({
      usuario_id: str(m['usuario_id']),
      nombre: str(m['nombre']),
      entregadas: Number(m['entregadas'] ?? 0),
      pendientes: Number(m['pendientes'] ?? 0),
      atrasadas: Number(m['atrasadas'] ?? 0),
    })),
    preguntas_sin_respuesta: Number(o['preguntas_sin_respuesta'] ?? 0),
  };
}
