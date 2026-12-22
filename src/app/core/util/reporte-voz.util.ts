// EL2 — reporte por nota de voz: piezas puras (sin red ni Angular) para poder probarlas.

/** Duración máxima de la nota (3 min, EL2b). */
export const MAX_VOZ_SEG = 180;

/** Relleno SOLO para servidores anteriores a EL2 (el actual de SGC espera título y descripción vacíos y pone el suyo). */
export const ASUNTO_VOZ_VACIO = 'Reporte por voz';
export const DESCRIPCION_VOZ_VACIA = 'Nota de voz adjunta. Se transcribe y se llena sola.';

export type VozEstado = 'pendiente' | 'listo' | 'fallo' | 'sin_consentimiento';
export type TipoReporteVoz = 'error' | 'mejora' | 'duda';

/** Lo que devuelve la edge `reporte-desde-voz` (contrato de SGC, PROMPT-176 F6.2). */
export interface ResultadoVoz {
  tipo: TipoReporteVoz;
  asunto: string;
  descripcion: string;
  pantalla: string | null;
  pasos: string[];
  impide_trabajar: boolean;
  resumen: string[];
}

const TIPOS: TipoReporteVoz[] = ['error', 'mejora', 'duda'];

/** El servidor usa el vocabulario de la web (bug/sugerencia/comentario); la app usa error/mejora/duda. */
function tipoDeServidor(t: unknown): TipoReporteVoz {
  const v = typeof t === 'string' ? t.toLowerCase() : '';
  if (v === 'mejora' || v === 'sugerencia') return 'mejora';
  if (v === 'duda' || v === 'comentario' || v === 'pregunta') return 'duda';
  return 'error'; // bug / error / desconocido
}

const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const lista = (v: unknown, max: number, len: number): string[] =>
  Array.isArray(v) ? v.map((x) => texto(x, len)).filter(Boolean).slice(0, max) : [];

/**
 * Valida y recorta lo que llegó de la edge (nunca confiar en la forma). Devuelve null si no hay nada utilizable
 * (sin asunto ni descripción), para que quien llama caiga a «transcripción en Qué pasó».
 */
export function normalizarResultadoVoz(raw: unknown): ResultadoVoz | null {
  if (!raw || typeof raw !== 'object') return null;
  // SGC responde `{ ok, reporte: {...} }`; se acepta también el objeto plano.
  const top = raw as Record<string, unknown>;
  const r = (top['reporte'] && typeof top['reporte'] === 'object' ? top['reporte'] : top) as Record<string, unknown>;
  const asunto = texto(r['asunto'], 80);
  const descripcion = texto(r['descripcion'], 4000);
  if (!asunto && !descripcion) return null;
  const tipo = tipoDeServidor(r['tipo']);
  return {
    tipo,
    asunto,
    descripcion,
    pantalla: texto(r['pantalla'], 120) || null,
    pasos: lista(r['pasos'], 10, 300),
    impide_trabajar: r['impide_trabajar'] === true,
    resumen: lista(r['resumen'], 5, 300),
  };
}

/** `voz_resumen` llega como lista (app) o como objeto `{ resumen: [...] }` (servidor): siempre lista de textos. */
export function resumenDeVoz(v: unknown): string[] | null {
  const lista = Array.isArray(v) ? v : v && typeof v === 'object' ? (v as { resumen?: unknown }).resumen : null;
  if (!Array.isArray(lista)) return null;
  const out = lista.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 5);
  return out.length ? out : null;
}

/** Texto de «Cuéntanos» armado con lo que entendió la IA (el formulario solo tiene título y descripción). */
export function descripcionDesdeVoz(r: ResultadoVoz): string {
  const partes: string[] = [];
  if (r.descripcion) partes.push(r.descripcion);
  if (r.pantalla) partes.push(`Pantalla: ${r.pantalla}`);
  if (r.pasos.length) partes.push('Pasos:\n' + r.pasos.map((p, i) => `${i + 1}. ${p}`).join('\n'));
  if (r.impide_trabajar) partes.push('Esto me impide trabajar.');
  return partes.join('\n\n');
}

/** Llena SOLO lo que la persona dejó vacío (no pisa lo que ya escribió, EL2e). */
export function llenarSinPisar(
  actual: { asunto: string; descripcion: string },
  nuevo: { asunto: string; descripcion: string },
): { asunto: string; descripcion: string } {
  return {
    asunto: actual.asunto.trim() ? actual.asunto : nuevo.asunto,
    descripcion: actual.descripcion.trim() ? actual.descripcion : nuevo.descripcion,
  };
}

/** Extensión de archivo para el audio grabado (MediaRecorder: webm en Android/Chrome, mp4 en iOS/Safari). */
export function extensionAudio(mime: string | null | undefined): string {
  const m = (mime ?? '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  return 'webm';
}

/** Ruta del audio en el bucket `reportes` (EL2b): `<usuario>/<reporte>/voz-<uuid>.<ext>`. */
export function rutaAudioReporte(usuarioId: string, reporteId: string, uuid: string, mime: string | null | undefined): string {
  return `${usuarioId}/${reporteId}/voz-${uuid}.${extensionAudio(mime)}`;
}

export type CausaFalloVoz = 'sin_consentimiento' | 'no_configurado' | 'sin_conexion' | 'servicio';

/**
 * Clasifica el fallo de `transcribe-now` / `reporte-desde-voz` por status HTTP y código del cuerpo. El servidor es la
 * autoridad del consentimiento de IA (403 `sin_consentimiento_ia`): la copia local puede estar desfasada.
 */
export function causaDeFalloVoz(status: number | null | undefined, codigo: string | null | undefined): CausaFalloVoz {
  if (codigo === 'sin_consentimiento_ia') return 'sin_consentimiento';
  if (status === 503 || codigo === 'stt_not_configured') return 'no_configurado';
  if (status == null || status === 0) return 'sin_conexion'; // functions.invoke no llegó a la edge
  if (status === 403 && !codigo) return 'sin_consentimiento';
  return 'servicio';
}

/** ¿El error de un RPC es «firma/función no encontrada» (PGRST202)? → el servidor aún no tiene ese parámetro. */
export function esFirmaNoEncontrada(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return err.code === 'PGRST202' || msg.includes('could not find the function') || msg.includes('schema cache');
}

export interface VozEnvio {
  blobPath: string;
  duracionSeg: number;
  estado: VozEstado;
  transcripcion: string | null;
  resumen: string[] | null;
}

/**
 * Escalera de argumentos para `crear_reporte_app` (app vieja ↔ RPC nueva y al revés). De la más completa a la más
 * simple; cada paso se intenta solo si el anterior respondió «firma no encontrada»:
 *  1. contrato completo (audio + estado + transcripción/resumen que la app ya obtuvo con señal),
 *  2. contrato mínimo de SGC (solo `p_audio_path` / `p_audio_duracion`),
 *  3. sin audio (RPC anterior a EL2: el texto llega igual).
 * Sin voz devuelve un único paso (el de siempre).
 */
export function escaleraCrearReporte(
  base: Record<string, unknown>,
  voz: VozEnvio | null,
): Record<string, unknown>[] {
  if (!voz) return [base];
  const minimo = { ...base, p_audio_path: voz.blobPath, p_audio_duracion: voz.duracionSeg };
  const completo = {
    ...minimo,
    p_voz_estado: voz.estado,
    p_voz_transcripcion: voz.transcripcion,
    p_voz_resumen: voz.resumen,
  };
  // Último escalón (RPC anterior a EL2): ahí el texto no puede ir vacío, se le pone el relleno de siempre.
  const sinAudio = {
    ...base,
    p_asunto: String(base['p_asunto'] ?? '').trim() ? base['p_asunto'] : ASUNTO_VOZ_VACIO,
    p_descripcion: String(base['p_descripcion'] ?? '').trim() ? base['p_descripcion'] : DESCRIPCION_VOZ_VACIA,
  };
  return [completo, minimo, sinAudio];
}

/**
 * EM5 — repite `intento` hasta `max` veces (default 3) mientras devuelva `null` (fallo transitorio de la IA).
 * `espera` se inyecta para poder probarlo sin relojes. Un intento que lanza cuenta como `null`.
 * Si `intento` devuelve `'parar'` no se insiste (p. ej. sin saldo: repetir no sirve).
 */
export async function conReintentos<T>(
  intento: (n: number) => Promise<T | null | 'parar'>,
  max = 3,
  espera: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T | null> {
  for (let n = 1; n <= max; n++) {
    let r: T | null | 'parar' = null;
    try {
      r = await intento(n);
    } catch {
      r = null;
    }
    if (r === 'parar') return null;
    if (r !== null) return r;
    if (n < max) await espera(500 * n);
  }
  return null;
}
