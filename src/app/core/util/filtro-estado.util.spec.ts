import { alternarEstado, claveFiltroEstado, filtrarPorEstado, leerSeleccionGuardada, opcionesDeEstados } from './filtro-estado.util';

describe('filtro por estado (EM11.3)', () => {
  const filas = [
    { id: 1, fase: 'emitido' },
    { id: 2, fase: 'entregado' },
    { id: 3, fase: 'emitido' },
    { id: 4, fase: null },
  ];
  const estadoDe = (x: { fase: string | null }) => x.fase;

  it('sin selección muestra todo', () => {
    expect(filtrarPorEstado(filas, [], estadoDe).length).toBe(4);
  });
  it('con selección deja solo esos estados (y descarta los sin estado)', () => {
    expect(filtrarPorEstado(filas, ['emitido'], estadoDe).map((f) => f.id)).toEqual([1, 3]);
    expect(filtrarPorEstado(filas, ['emitido', 'entregado'], estadoDe).map((f) => f.id)).toEqual([1, 2, 3]);
  });
  it('alternar agrega y quita sin mutar', () => {
    const a: string[] = [];
    const b = alternarEstado(a, 'x');
    expect(a).toEqual([]);
    expect(b).toEqual(['x']);
    expect(alternarEstado(b, 'x')).toEqual([]);
  });
  it('las opciones salen de lo que hay, con conteo', () => {
    expect(opcionesDeEstados(filas, estadoDe, (v) => v.toUpperCase())).toEqual([
      { valor: 'emitido', etiqueta: 'EMITIDO', n: 2 },
      { valor: 'entregado', etiqueta: 'ENTREGADO', n: 1 },
    ]);
  });
  it('lo guardado se lee a prueba de basura', () => {
    expect(leerSeleccionGuardada('["a","b"]')).toEqual(['a', 'b']);
    expect(leerSeleccionGuardada('no es json')).toEqual([]);
    expect(leerSeleccionGuardada('{"a":1}')).toEqual([]);
    expect(leerSeleccionGuardada(null)).toEqual([]);
    expect(claveFiltroEstado('conduces')).toBe('filtro_estado.conduces');
  });
});
