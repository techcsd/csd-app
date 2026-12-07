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

// EF4 (PROMPT-165 F1) — «Enviar a compra lo que no alcance en el almacén» + resumen previo exacto.
// Espejo de `requisicion-modo.util.ts` de la web: UN solo comportamiento en ambos lados.
// Contrato de `sgc.aprobar_requisicion` (164-F1): `p_faltante_a_compra boolean` (default true en el
// servidor). Aquí SOLO se manda cuando es `false`: con `true` el payload queda idéntico al de antes
// (un servidor sin 164-F1 no recibe una clave que no entiende → compatibilidad hacia atrás).

export interface RenglonAprobacion extends RenglonModo {
  articulo_id: string | null;
  cantidad: number;
}

export interface ResumenAprobacion {
  /** Unidades que salen del almacén (lo que alcanza en stock). */
  despacha: number;
  /** Unidades a compra (renglones «Comprar» + faltante si la casilla está marcada). */
  aCompra: number;
  /** Unidades que quedan pendientes (faltante con la casilla desmarcada). */
  pendiente: number;
}

/** Valor inicial de la casilla: marcada solo si algún renglón está en «Comprar». */
export function faltanteACompraInicial(items: RenglonModo[], modos: ModosPorRenglon): boolean {
  return resumenModos(items, modos).aCompra > 0;
}

/** Renglones «Del almacén» sin artículo del catálogo: no hay stock que descontar → no se pueden despachar. */
export function renglonesSinCatalogo<T extends RenglonAprobacion>(items: T[], modos: ModosPorRenglon): T[] {
  return items.filter((i) => modoDe(modos, i.id) === 'despachar' && !i.articulo_id);
}

export const MSG_RENGLON_SIN_CATALOGO = 'Mapea el renglón al catálogo o márcalo como Comprar';

/**
 * «Se despacha: X · A compra: Y · Queda pendiente: Z». `stockDe` = stock del almacén elegido por
 * artículo. Con `stockDe` null (sin almacén elegido) devuelve null salvo que todo vaya a compra.
 */
export function resumenAprobacion(
  items: RenglonAprobacion[],
  modos: ModosPorRenglon,
  stockDe: ((articuloId: string) => number) | null,
  faltanteACompra: boolean,
): ResumenAprobacion | null {
  let despacha = 0;
  let aCompra = 0;
  let pendiente = 0;
  for (const it of items) {
    if (modoDe(modos, it.id) === 'comprar') {
      aCompra += it.cantidad;
      continue;
    }
    if (!stockDe) return null;
    const stock = it.articulo_id ? Math.max(0, stockDe(it.articulo_id)) : 0;
    const sale = Math.min(it.cantidad, stock);
    const falta = it.cantidad - sale;
    despacha += sale;
    if (faltanteACompra) aCompra += falta;
    else pendiente += falta;
  }
  return { despacha, aCompra, pendiente };
}

/** Parámetro extra del RPC: `{ p_faltante_a_compra: false }` solo al desmarcar; `{}` si no. */
export function paramFaltante(faltanteACompra: boolean): { p_faltante_a_compra?: false } {
  return faltanteACompra ? {} : { p_faltante_a_compra: false };
}
