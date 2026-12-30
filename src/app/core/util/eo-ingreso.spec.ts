import { describe, expect, it } from 'vitest';
import { normalizarIngreso } from '../models/rrhh-ingreso.model';

describe('EO2 · ingreso', () => {
  it('agrupa por bloque en orden y marca lo hecho', () => {
    const r = normalizarIngreso({
      items: [
        { id: 'b', bloque: 4, titulo: 'SGC', estado: 'completado' },
        { id: 'a', bloque: 1, titulo: 'Cédula', estado: 'pendiente' },
      ],
    });
    expect(r?.map((b) => [b.bloque, b.items[0].hecho])).toEqual([[1, false], [4, true]]);
  });
  it('respuesta vacía o desconocida: la sección no aparece', () => {
    expect(normalizarIngreso(null)).toBeNull();
    expect(normalizarIngreso({ items: [] })).toBeNull();
  });
});
