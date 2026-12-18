// EJ4 — errores de las edges de reuniones (`reunion-procesar`, `reunion-preguntar`): responden
// `{ error, codigo }` con el texto ya en palabras simples. supabase-js entrega `error.context`
// como un Response: hay que leer su JSON (si no, solo se ve "Edge Function returned a non-2xx").

export interface ErrorEdge {
  mensaje: string;
  codigo: string | null;
}

/** Códigos del servidor que NO se arreglan reintentando solos (el usuario o Tecnología deben actuar). */
export const CODIGOS_EDGE_PERMANENTES = ['sin_voz', 'stt_sin_saldo', 'sin_permiso'];

const FALLBACK = 'No se pudo procesar la grabación. Intenta de nuevo en unos minutos.';

export async function leerErrorEdge(error: unknown): Promise<ErrorEdge> {
  const ctx = (error as { context?: unknown } | null)?.context;
  try {
    if (ctx && typeof (ctx as Response).json === 'function') {
      const body = (await (ctx as Response).clone().json()) as { error?: unknown; codigo?: unknown } | null;
      const mensaje = typeof body?.error === 'string' && body.error.trim() ? body.error.trim() : '';
      const codigo = typeof body?.codigo === 'string' ? body.codigo : null;
      if (mensaje) return { mensaje, codigo };
    }
  } catch {
    // cuerpo no JSON → cae al mensaje genérico
  }
  return { mensaje: FALLBACK, codigo: null };
}
