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
  /** EM11.6 — ruta web del pendiente («Ir al pendiente»); se traduce a ruta de la app al abrir. */
  ruta: string | null;
}

/** EM-H2 — una fila por plantilla (antes: la misma entrega diaria repetida 10 veces). */
export interface AgenteEntregaGrupo {
  nombre: string;
  frecuencia: string | null;
  ruta: string | null;
  atrasadas: number;
  pendientes: number;
  /** Límite más cercano entre las no entregadas. */
  proxima: string | null;
  /** Primera entrega que se puede marcar a mano (para «Ya lo entregué»). */
  manualId: string | null;
  estado: EntregaEstado;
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
    limite: strN(o['limite'] ?? o['limite_at'] ?? o['vence_at']),
    entregado_at: strN(o['entregado_at']),
    manual: o['manual'] === true || o['detector'] === 'manual' || o['estado'] === 'pendiente' || o['estado'] === 'atrasado',
    frecuencia: strN(o['frecuencia']),
    ruta: strN(o['ruta']),
  };
}

/** Agrupa por nombre de plantilla. */
export function agruparEntregas(es: AgenteEntrega[]): AgenteEntregaGrupo[] {
  const m = new Map<string, AgenteEntrega[]>();
  for (const e of es) m.set(e.nombre, [...(m.get(e.nombre) ?? []), e]);
  return [...m.entries()]
    .map(([nombre, l]): AgenteEntregaGrupo => {
      const abiertas = l.filter((e) => e.estado === 'pendiente' || e.estado === 'atrasado');
      const atrasadas = abiertas.filter((e) => e.estado === 'atrasado').length;
      const limites = abiertas.map((e) => e.limite).filter((x): x is string => !!x).sort();
      return {
        nombre,
        frecuencia: l[0].frecuencia,
        ruta: l.find((e) => e.ruta)?.ruta ?? null,
        atrasadas,
        pendientes: abiertas.length,
        proxima: limites[0] ?? null,
        manualId: abiertas.find((e) => e.manual)?.id ?? null,
        estado: atrasadas ? 'atrasado' : abiertas.length ? 'pendiente' : l.every((e) => e.estado === 'exento') ? 'exento' : 'entregado',
      };
    })
    .sort((a, b) => b.atrasadas - a.atrasadas || (a.proxima ?? 'z').localeCompare(b.proxima ?? 'z'));
}

export function normalizarSolicitud(o: Obj, miId: string | null = null): AgenteSolicitud {
  // El servidor manda de_usuario / para_usuario (+ nombres): «entrante» = me preguntaron a mí.
  const saliente = miId != null ? str(o['de_usuario']) === miId : o['direccion'] === 'saliente';
  return {
    id: str(o['id']),
    de_nombre: strN(o['de_nombre']),
    para_nombre: strN(o['para_nombre']),
    direccion: saliente ? 'saliente' : 'entrante',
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

/** Valor del servidor (auto|csd_chat|csd_app|ambas) → el de la UI (chat|app|ambas). */
export function avisosDesdeServidor(v: unknown): AgenteAjustes['avisos_mensajes_en'] {
  const x = str(v);
  return x === 'csd_app' || x === 'app' ? 'app' : x === 'ambas' ? 'ambas' : 'chat';
}
export function avisosAServidor(v: AgenteAjustes['avisos_mensajes_en']): string {
  return v === 'app' ? 'csd_app' : v === 'ambas' ? 'ambas' : 'csd_chat';
}

/** `agente_personal.ajustes` (jsonb anidado) + `pausado` → forma plana de la UI. */
export function normalizarAjustes(v: unknown, pausado = false): AgenteAjustes {
  const o = obj(v);
  const can = obj(o['canales']);
  const sil = obj(o['silencio']);
  const rec = o['recordar_evento_min'] ?? o['recordar_eventos_min'];
  return {
    pausado,
    silencio_desde: str(sil['desde'], AJUSTES_DEFECTO.silencio_desde),
    silencio_hasta: str(sil['hasta'], AJUSTES_DEFECTO.silencio_hasta),
    silencio_domingo: sil['domingo'] !== false,
    hora_reportes: strN(o['hora_reportes']),
    avisos_mensajes_en: avisosDesdeServidor(o['avisos_mensajes_en']),
    canales: { push: can['push'] !== false, correo: can['correo'] === true },
    recordar_eventos_min: typeof rec === 'number' ? rec : 15,
  };
}

/** Cambio parcial de la UI → `p_ajustes` (el servidor hace merge superficial: se manda silencio/canales completos). */
export function ajustesAServidor(parcial: Partial<AgenteAjustes>, actual: Obj): Obj {
  const out: Obj = {};
  if (parcial.avisos_mensajes_en) out['avisos_mensajes_en'] = avisosAServidor(parcial.avisos_mensajes_en);
  if (parcial.silencio_desde != null || parcial.silencio_hasta != null || parcial.silencio_domingo != null) {
    const s = obj(actual['silencio']);
    out['silencio'] = {
      ...s,
      ...(parcial.silencio_desde != null ? { desde: parcial.silencio_desde } : {}),
      ...(parcial.silencio_hasta != null ? { hasta: parcial.silencio_hasta } : {}),
      ...(parcial.silencio_domingo != null ? { domingo: parcial.silencio_domingo } : {}),
    };
  }
  if (parcial.canales) out['canales'] = { ...obj(actual['canales']), push: parcial.canales.push, correo: parcial.canales.correo };
  if (parcial.hora_reportes !== undefined) out['hora_reportes'] = parcial.hora_reportes;
  if (parcial.recordar_eventos_min != null) out['recordar_evento_min'] = parcial.recordar_eventos_min;
  return out;
}

/** «Ahora» = lo más urgente: una entrega atrasada, o el recordatorio que vence en las próximas 2 h. */
function calcularAhora(entregables: AgenteEntrega[], recordatorios: AgenteRecordatorio[]): AgenteAhora | null {
  const atrasada = entregables.find((e) => e.estado === 'atrasado');
  if (atrasada) return { titulo: atrasada.nombre, detalle: null, recordatorio_id: null, entrega_id: atrasada.id };
  const limite = Date.now() + 2 * 3_600_000;
  const r = recordatorios
    .filter((x) => (x.estado === 'pendiente' || x.estado === 'pospuesto' || x.estado === 'enviado') && new Date(x.cuando).getTime() <= limite)
    .sort((x, y) => x.cuando.localeCompare(y.cuando))[0];
  return r ? { titulo: r.texto, detalle: null, recordatorio_id: r.id, entrega_id: null } : null;
}

export function normalizarPanel(raw: unknown, miId: string | null = null): AgentePanel {
  const o = obj(raw);
  const ag = obj(o['agente']);
  const entregables = arr(o['entregas'] ?? o['entregables']).map(normalizarEntrega);
  const recordatorios = arr(o['recordatorios']).map(normalizarRecordatorio);
  return {
    activo: ag['activo'] !== false,
    ahora: calcularAhora(entregables, recordatorios),
    // `hoy` (Google + SGC) lo completa la pantalla con el calendario; `para_ok` aún no tiene RPC de lista.
    hoy: [],
    para_ok: [],
    entregables,
    solicitudes: arr(o['solicitudes']).map((s) => normalizarSolicitud(s, miId)),
    recordatorios,
    informes: arr(o['informes']).map(normalizarInforme),
    ajustes: normalizarAjustes(ag['ajustes'], ag['pausado'] === true),
    es_jefe: false,
  };
}

/** `agente_mi_equipo()` devuelve un ARREGLO (vacío si no eres jefe de nadie). */
export function normalizarEquipo(raw: unknown): MiEquipo {
  const lista = Array.isArray(raw) ? arr(raw) : arr(obj(raw)['miembros']);
  return {
    miembros: lista.map((m) => ({
      usuario_id: str(m['usuario_id']),
      nombre: str(m['nombre']),
      entregadas: Number(m['entregadas_semana'] ?? m['entregadas'] ?? 0),
      pendientes: Number(m['pendientes'] ?? 0),
      atrasadas: Number(m['atrasadas'] ?? 0),
    })),
    preguntas_sin_respuesta: lista.reduce((n, m) => n + Number(m['preguntas_sin_respuesta'] ?? 0), 0),
  };
}

/** EN3 — una entrega abierta de alguien de mi equipo (`agente_equipo_detalle`). Sin texto libre de la persona. */
export interface EquipoEntrega {
  id: string;
  nombre: string;
  limite: string | null;
  vehiculo: string | null;
}

export interface EquipoDetalle {
  atrasadas: EquipoEntrega[];
  hoy: EquipoEntrega[];
  /** El servidor permite un recordatorio por persona al día, venga de quien venga. */
  recordadoHoy: boolean;
}

/** `{atrasadas, hoy, recordado_hoy}` de `agente_equipo_detalle`; filas con `entrega_id` y `vence_at`. */
export function normalizarEquipoDetalle(raw: unknown): EquipoDetalle {
  const una = (o: Obj): EquipoEntrega => ({
    id: str(o['id'] ?? o['entrega_id']),
    nombre: str(o['nombre'] ?? o['entregable']),
    limite: strN(o['limite'] ?? o['vence_at'] ?? o['limite_at'] ?? o['periodo']),
    vehiculo: strN(o['vehiculo'] ?? o['placa']),
  });
  const o = obj(raw);
  return { atrasadas: arr(o['atrasadas']).map(una), hoy: arr(o['hoy']).map(una), recordadoHoy: o['recordado_hoy'] === true };
}
