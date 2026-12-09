/**
 * EH6 — «hay N en <otro código>»: el mismo material con DOS códigos (p. ej. el original y su «(copia)» que llega de
 * Odoo). Si el artículo que se mira tiene 0 y otro con el mismo nombre normalizado tiene existencia, se avisa para que
 * nadie concluya «no hay stock» cuando sí hay (reporte de Raykler 08-dic). Lógica pura, sin Angular.
 */

export interface ArticuloNombre {
  id: string;
  nombre: string;
  codigo?: string | null;
}

/** Minúsculas, sin acentos, sin «(copia)» ni signos: dos nombres «iguales a la vista» dan la misma clave. */
export function claveNombre(nombre: string | null | undefined): string {
  return (nombre ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(\s*copia\s*\d*\s*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface OtroConExistencia {
  codigo: string;
  cantidad: number;
}

/**
 * Para un artículo SIN existencia, devuelve otro artículo con el mismo nombre normalizado que SÍ tiene (el de mayor
 * cantidad). `null` si el artículo tiene existencia, no hay gemelo, o el gemelo tampoco tiene.
 */
export function otroConExistencia(
  articulo: ArticuloNombre,
  todos: readonly ArticuloNombre[],
  existenciaDe: (id: string) => number | null | undefined,
): OtroConExistencia | null {
  if ((existenciaDe(articulo.id) ?? 0) > 0) return null;
  const clave = claveNombre(articulo.nombre);
  if (!clave) return null;
  let mejor: OtroConExistencia | null = null;
  for (const o of todos) {
    if (o.id === articulo.id || claveNombre(o.nombre) !== clave) continue;
    const q = existenciaDe(o.id) ?? 0;
    if (q > 0 && (!mejor || q > mejor.cantidad)) mejor = { codigo: o.codigo || o.nombre, cantidad: q };
  }
  return mejor;
}
