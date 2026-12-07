import { faltanteACompraInicial, itemsConModo, modoDe, paramFaltante, renglonesSinCatalogo, resumenAprobacion, resumenModos, todoA, todoComprar } from './requisicion-modo';

const items = [
  { id: 'a', descripcion: 'Cemento', cantidad: 10 },
  { id: 'b', descripcion: 'Varilla', cantidad: 5 },
  { id: 'c', descripcion: 'Arena', cantidad: 2 },
];

describe('requisicion-modo (ED18)', () => {
  it('por defecto todo es "despachar" (comportamiento de siempre)', () => {
    expect(modoDe({}, 'a')).toBe('despachar');
    expect(resumenModos(items, {})).toEqual({ delAlmacen: 3, aCompra: 0 });
    expect(todoComprar(items, {})).toBe(false);
  });

  it('mezcla: resumen "N del almacén · M a compra"', () => {
    expect(resumenModos(items, { b: 'comprar' })).toEqual({ delAlmacen: 2, aCompra: 1 });
  });

  it('atajos y todoComprar (el almacén se oculta solo si todo es compra)', () => {
    const todoC = todoA(items, 'comprar');
    expect(todoComprar(items, todoC)).toBe(true);
    expect(todoComprar(items, todoA(items, 'despachar'))).toBe(false);
    expect(todoComprar([], {})).toBe(false);
  });

  it('payload: sin renglones en compra queda idéntico al anterior (sin clave modo ni id)', () => {
    const out = itemsConModo(items, {});
    expect(out).toEqual([
      { descripcion: 'Cemento', cantidad: 10 },
      { descripcion: 'Varilla', cantidad: 5 },
      { descripcion: 'Arena', cantidad: 2 },
    ]);
    expect(out.some((i) => 'modo' in i)).toBe(false);
  });

  it('payload: solo los renglones a compra llevan modo "comprar"', () => {
    const out = itemsConModo(items, { b: 'comprar' });
    expect(out[0]).not.toHaveProperty('modo');
    expect(out[1]).toMatchObject({ descripcion: 'Varilla', modo: 'comprar' });
    expect(out[2]).not.toHaveProperty('modo');
  });
});

describe('requisicion-modo (EF4: faltante a compra explícito)', () => {
  const its = [
    { id: 'a', articulo_id: 'A', cantidad: 10 },
    { id: 'b', articulo_id: 'B', cantidad: 5 },
    { id: 'c', articulo_id: null, cantidad: 2 },
  ];
  const stock = (id: string) => ({ A: 4, B: 50 })[id as 'A' | 'B'] ?? 0;

  it('casilla inicial: marcada solo si hay renglones en Comprar', () => {
    expect(faltanteACompraInicial(its, {})).toBe(false);
    expect(faltanteACompraInicial(its, { b: 'comprar' })).toBe(true);
  });

  it('renglón sin catálogo + Del almacén se bloquea; en Comprar no', () => {
    expect(renglonesSinCatalogo(its, {}).map((i) => i.id)).toEqual(['c']);
    expect(renglonesSinCatalogo(its, { c: 'comprar' })).toEqual([]);
  });

  it('casilla desmarcada: el faltante queda pendiente', () => {
    expect(resumenAprobacion(its.slice(0, 2), {}, stock, false)).toEqual({ despacha: 9, aCompra: 0, pendiente: 6 });
  });

  it('casilla marcada: el faltante va a compra', () => {
    expect(resumenAprobacion(its.slice(0, 2), {}, stock, true)).toEqual({ despacha: 9, aCompra: 6, pendiente: 0 });
  });

  it('renglones en Comprar van enteros a compra aunque haya stock', () => {
    expect(resumenAprobacion(its.slice(0, 2), { b: 'comprar' }, stock, false)).toEqual({ despacha: 4, aCompra: 5, pendiente: 6 });
  });

  it('sin almacén elegido no se calcula; todo Comprar sí', () => {
    expect(resumenAprobacion(its.slice(0, 2), {}, null, true)).toBeNull();
    expect(resumenAprobacion(its.slice(0, 2), { a: 'comprar', b: 'comprar' }, null, true)).toEqual({ despacha: 0, aCompra: 15, pendiente: 0 });
  });

  it('p_faltante_a_compra solo viaja cuando es false (compat con servidor sin 164-F1)', () => {
    expect(paramFaltante(true)).toEqual({});
    expect(paramFaltante(false)).toEqual({ p_faltante_a_compra: false });
  });
});
