// EM11.3 — «Filtrar por estado»: lógica pura (selección múltiple de estados, vacía = todos).

export interface OpcionEstado {
  valor: string;
  etiqueta: string;
  /** Cuántos elementos tienen ese estado (para el chip «Entregado · 3»). */
  n?: number;
}

/** Agrega o quita un estado de la selección (no muta). */
export function alternarEstado(seleccion: readonly string[], valor: string): string[] {
  return seleccion.includes(valor) ? seleccion.filter((v) => v !== valor) : [...seleccion, valor];
}

/** Con la selección vacía se muestra todo; si no, solo los que estén en alguno de los estados elegidos. */
export function filtrarPorEstado<T>(items: readonly T[], seleccion: readonly string[], estadoDe: (x: T) => string | null | undefined): T[] {
  if (!seleccion.length) return [...items];
  return items.filter((x) => {
    const e = estadoDe(x);
    return !!e && seleccion.includes(e);
  });
}

/** Opciones a partir de lo que realmente hay en la lista (orden de aparición) con su conteo. */
export function opcionesDeEstados<T>(items: readonly T[], estadoDe: (x: T) => string | null | undefined, etiqueta: (v: string) => string): OpcionEstado[] {
  const cuenta = new Map<string, number>();
  for (const x of items) {
    const e = estadoDe(x);
    if (e) cuenta.set(e, (cuenta.get(e) ?? 0) + 1);
  }
  return [...cuenta.entries()].map(([valor, n]) => ({ valor, etiqueta: etiqueta(valor), n }));
}

/** Lo guardado en Preferences es texto: se lee a prueba de basura (nunca lanza). */
export function leerSeleccionGuardada(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x).slice(0, 20) : [];
  } catch {
    return [];
  }
}

/** Clave de Preferences por pantalla. */
export function claveFiltroEstado(pantalla: string): string {
  return `filtro_estado.${pantalla}`;
}
