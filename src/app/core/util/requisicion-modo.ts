/**
 * ED18 (PROMPT-163 F4, nota 10) — modelo puro de "Del almacén / Comprar" por renglón al
 * aprobar una requisición. Espejo del contrato de `sgc.aprobar_requisicion` (162-F10):
 * cada renglón de `p_items` puede llevar `modo: 'despachar' | 'comprar'` (default
 * 'despachar'); `p_bodega_id` puede ir null SOLO si todos los renglones son 'comprar'.
 */
export type ModoRenglon = 'despachar' | 'comprar';

export interface RenglonModo {
  id: string;
}

export type ModosPorRenglon = Record<string, ModoRenglon>;

export function modoDe(modos: ModosPorRenglon, id: string): ModoRenglon {
  return modos[id] ?? 'despachar';
}

export function todoA(items: RenglonModo[], modo: ModoRenglon): ModosPorRenglon {
  return Object.fromEntries(items.map((i) => [i.id, modo]));
}

/** ¿Todos los renglones van a compra? (con 0 renglones → false: no se oculta el almacén). */
export function todoComprar(items: RenglonModo[], modos: ModosPorRenglon): boolean {
  return items.length > 0 && items.every((i) => modoDe(modos, i.id) === 'comprar');
}

/** "N del almacén · M a compra" (conteo de renglones). */
export function resumenModos(items: RenglonModo[], modos: ModosPorRenglon): { delAlmacen: number; aCompra: number } {
  const aCompra = items.filter((i) => modoDe(modos, i.id) === 'comprar').length;
  return { delAlmacen: items.length - aCompra, aCompra };
}

/**
 * Añade `modo: 'comprar'` SOLO a los renglones marcados así. Si ninguno lo está el
 * payload queda idéntico al de antes de ED18 (compatibilidad hacia atrás con un
 * servidor sin 162-F10: nunca viaja una clave que no entiende).
 */
export function itemsConModo<T extends RenglonModo>(items: T[], modos: ModosPorRenglon): (Omit<T, 'id'> & { modo?: 'comprar' })[] {
  return items.map((it) => {
    const { id, ...resto } = it;
    return modoDe(modos, id) === 'comprar' ? { ...resto, modo: 'comprar' as const } : resto;
  });
}
