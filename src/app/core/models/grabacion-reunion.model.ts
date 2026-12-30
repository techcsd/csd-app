// EJ4 — modelo de la grabadora de reuniones presenciales (app). Espeja el contrato de SGC
// (sql/2026-12-16-ej4-reuniones-grabacion.sql + `AnalisisReunion` de reuniones.service.ts).

export type MarcadorTipo = 'acuerdo' | 'tarea' | 'pizarra';
export interface Marcador {
  tipo: MarcadorTipo;
  segundo: number;
}

/** Un trozo (≈5 min) de audio. `subida` = ya está en `reuniones-audio` y registrado en el servidor. */
export interface ParteGrabacion {
  orden: number;
  segundos: number;
  subida: boolean;
}

export type EstadoGrabacionLocal =
  | 'grabando'
  | 'pausada'
  | 'interrumpida' // la app/teléfono se cerró a medias: se ofrece recuperar
  | 'terminada' // detenida, aún no encolada
  | 'subiendo' // encolada en el outbox
  | 'procesando' // el servidor transcribe y arma el acta con IA
  | 'lista'
  | 'error';

/** Fila local (Dexie `grabaciones_reunion`). `id` es también el nombre de la carpeta nativa. */
export interface GrabacionLocal {
  id: string;
  titulo: string;
  proyectoId: string | null;
  /** Reunión ya programada desde la que se grabó («Grabar ahora»); null = se crea al vuelo. */
  reunionIdExistente: string | null;
  participantes: string[];
  /** Hora en que se marcó «avisé a los presentes» (queda registrada en el servidor). */
  avisoAt: string;
  estado: EstadoGrabacionLocal;
  inicio: number;
  partes: ParteGrabacion[];
  marcadores: Marcador[];
  duracionSeg: number;
  backend: 'nativo' | 'web';
  grabacionIdSrv?: string;
  reunionIdSrv?: string;
  error?: string;
}

/** Fila de audio guardada en el navegador (respaldo web/PWA, sin carpeta nativa). */
export interface ParteWeb {
  id: string; // `${grabacion}:${orden}`
  grabacion_id: string;
  orden: number;
  data: ArrayBuffer;
  type: string;
}

export interface NuevaGrabacion {
  titulo: string;
  proyectoId: string | null;
  reunionIdExistente: string | null;
  participantes: string[];
}

/** Estado del servidor para una grabación (`reunion_grabaciones`). */
export interface GrabacionServidor {
  id: string;
  estado: 'grabando' | 'subiendo' | 'procesando' | 'lista' | 'error';
  error: string | null;
  partes_subidas: number;
  partes_esperadas: number | null;
  costo_estimado: number | null;
}

/** Lo que la IA produjo (`reunion_actas.analisis`). Todo opcional: el parser rellena lo que falte. */
export interface AnalisisReunion {
  resumen_corto?: string;
  resumen_detallado?: { tema: string; texto: string }[];
  acuerdos?: { texto: string; responsable_nombre?: string | null; responsable_id?: string | null; fecha?: string | null; segundo?: number; responsable_estado?: string | null }[];
  decisiones?: string[];
  riesgos?: string[];
  preguntas_abiertas?: string[];
  obra_detectada?: string | null;
  palabras_clave?: string[];
  hablantes?: { etiqueta: string; nombre_probable?: string | null }[];
  /** EO10 — lo que se dijo en cada bloque de ~5 min (actas nuevas). */
  puntos_por_bloque?: { segundo: number; titulo: string; puntos: string[] }[];
  cronologia?: { segundo: number; titulo: string }[];
  sugerencias?: { tipo: string; titulo: string; detalle?: string; responsable_id?: string | null }[];
}

export interface SegmentoTranscripcion {
  segundo: number;
  texto: string;
  hablante?: string | null;
}

export interface ActaIA {
  id: string;
  reunion_id: string;
  resumen: string | null;
  version: number;
  origen: string | null;
  aprobada_at: string | null;
  enviada_at: string | null;
  analisis: AnalisisReunion | null;
  transcripcion: SegmentoTranscripcion[] | null;
  hablantes: Record<string, string> | null;
  costo_estimado: number | null;
  procesado_at: string | null;
}

export interface AcuerdoActa {
  id: string;
  texto: string;
  responsable_id: string | null;
  fecha: string | null;
  tarea_id: string | null;
  /** EO7 — 'lo_dijo' | 'por_confirmar' (actas nuevas; null tras cambiar el responsable a mano). */
  responsable_estado?: string | null;
  responsable_sugerido?: string | null;
}

/** Límites de la grabación (EJ4c): 3 h por reunión, aviso a las 2 h 45 min. */
export const LIMITE_SEG = 3 * 3600;
export const AVISO_LIMITE_SEG = 2 * 3600 + 45 * 60;
/** Batería baja: aviso al empezar y durante. */
export const BATERIA_BAJA_PCT = 10;
