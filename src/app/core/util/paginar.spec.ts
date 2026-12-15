import { describe, expect, it } from 'vitest';
import { leerTodo } from './paginar';

// Simula PostgREST: cada respuesta se corta en 1000 filas aunque el rango pida más.
const servidor = (total: number) => async (desde: number, hasta: number) => {
  const n = Math.max(0, Math.min(hasta, total - 1) - desde + 1);
  return { data: Array.from({ length: n }, (_, i) => desde + i), error: null };
};

describe('leerTodo (EI12)', () => {
  it('lee todas las filas aunque pasen de 1000', async () => {
    const filas = await leerTodo<number>(servidor(2500));
    expect(filas.length).toBe(2500);
    expect(filas[0]).toBe(0);
    expect(filas[2499]).toBe(2499);
  });
  it('exactamente 1000 filas: pide un bloque más y termina', async () => {
    expect((await leerTodo<number>(servidor(1000))).length).toBe(1000);
  });
  it('lista vacía o menor a un bloque', async () => {
    expect((await leerTodo<number>(servidor(0))).length).toBe(0);
    expect((await leerTodo<number>(servidor(37))).length).toBe(37);
  });
  it('propaga el error del servidor', async () => {
    await expect(leerTodo<number>(async () => ({ data: null, error: { message: 'boom' } }))).rejects.toThrow('boom');
  });
});
