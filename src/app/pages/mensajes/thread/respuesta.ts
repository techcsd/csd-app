// EM7 — «Responder» en el hilo SIN cambio de servidor: la cita viaja dentro del propio texto
// («> Autor: fragmento» en la primera línea). Cuando SGC agregue `responde_a`, esto se cambia por la columna.
import type { Mensaje } from '../../../core/services/mensajes.service';

const MAX_CITA = 90;

/** Fragmento corto de un mensaje para citarlo (texto, o su tipo si no tiene texto). */
export function resumenMensaje(m: Pick<Mensaje, 'contenido' | 'tipo' | 'archivo_mime' | 'archivo_nombre'>, t: (k: string) => string = (k) => k): string {
  const texto = citaYResto(m.contenido ?? '').resto.replace(/\s+/g, ' ').trim();
  if (texto) return texto.length > MAX_CITA ? texto.slice(0, MAX_CITA - 1) + '…' : texto;
  if (m.tipo === 'audio' || m.archivo_mime?.startsWith('audio/')) return t('Nota de voz');
  if (m.archivo_mime?.startsWith('image/')) return t('Foto');
  if (m.tipo === 'sticker') return t('Sticker');
  return m.archivo_nombre || t('Archivo');
}

/** Texto final a enviar: primera línea con la cita y debajo lo que escribió la persona. */
export function armarRespuesta(
  original: Pick<Mensaje, 'contenido' | 'tipo' | 'archivo_mime' | 'archivo_nombre' | 'autor_nombre'>,
  texto: string,
  t: (k: string) => string = (k) => k,
): string {
  const autor = (original.autor_nombre ?? '').trim() || t('Mensaje');
  return `> ${autor}: ${resumenMensaje(original, t)}\n${texto}`;
}

/** Inversa: si el texto empieza con una línea «> …» la separa como cita. */
export function citaYResto(contenido: string): { cita: string | null; resto: string } {
  if (!contenido.startsWith('> ')) return { cita: null, resto: contenido };
  const i = contenido.indexOf('\n');
  if (i < 0) return { cita: null, resto: contenido };
  return { cita: contenido.slice(2, i).trim(), resto: contenido.slice(i + 1) };
}
