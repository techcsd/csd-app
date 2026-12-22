// EM7 — avatar de iniciales con color estable (mismo nombre → mismo tono, en cualquier pantalla).

/** Hasta 2 iniciales: «Raykler Peña» → «RP»; una sola palabra → su primera letra. */
export function iniciales(nombre: string | null | undefined): string {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  const a = partes[0].charAt(0);
  const b = partes.length > 1 ? partes[partes.length - 1].charAt(0) : '';
  return (a + b).toUpperCase();
}

/** Índice de tono 0..7 estable para un nombre (hash simple; sin depender del orden de la lista). */
export function tonoAvatar(nombre: string | null | undefined): number {
  const s = (nombre ?? '').trim().toLowerCase();
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 8;
}
