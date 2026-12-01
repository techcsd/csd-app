import { itemsConModo, modoDe, resumenModos, todoA, todoComprar } from './requisicion-modo';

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
