import { describe, expect, it } from 'vitest';
import { claveNombre, otroConExistencia } from './duplicados-existencia.util';

describe('claveNombre (EH6)', () => {
  it('ignora «(copia)», acentos, mayúsculas y signos', () => {
    expect(claveNombre('RADIO BAOFENG (copia)')).toBe(claveNombre('Radio  Baofeng'));
    expect(claveNombre('CEMENTO PVC 1/4 GL')).toBe('cemento pvc 1 4 gl');
    expect(claveNombre('Tubería (Copia 2)')).toBe('tuberia');
  });
});

describe('otroConExistencia (EH6)', () => {
  const todos = [
    { id: 'a', nombre: 'RADIO BAOFENG', codigo: 'RB-1' },
    { id: 'b', nombre: 'RADIO BAOFENG (copia)', codigo: 'RB-2' },
    { id: 'c', nombre: 'CLAVO 2"', codigo: 'CL-1' },
  ];
  const stock: Record<string, number> = { a: 0, b: 9, c: 0 };
  const q = (id: string) => stock[id];
  it('el original sin existencia avisa del que sí tiene', () => {
    expect(otroConExistencia(todos[0], todos, q)).toEqual({ codigo: 'RB-2', cantidad: 9 });
  });
  it('el que tiene existencia no avisa', () => expect(otroConExistencia(todos[1], todos, q)).toBeNull());
  it('sin gemelo con existencia → null', () => expect(otroConExistencia(todos[2], todos, q)).toBeNull());
});
