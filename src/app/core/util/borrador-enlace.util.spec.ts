import { describe, expect, it } from 'vitest';
import { borradorIdDeTexto } from './borrador-enlace.util';

describe('borradorIdDeTexto (EH4)', () => {
  const id = 'ab031220-1feb-4adb-bce0-15cbbee4e7c6';
  it('extrae el id de un enlace web de borrador', () => {
    expect(borradorIdDeTexto(`Revisa y confirma: https://app.sgcconstructorasd.com/borrador/${id}`)).toBe(id);
  });
  it('también con markdown', () => {
    expect(borradorIdDeTexto(`[Abrir](https://dev.sgcconstructorasd.com/borrador/${id}) listo`)).toBe(id);
  });
  it('sin enlace → null', () => {
    expect(borradorIdDeTexto('Hola, ¿en qué te ayudo?')).toBeNull();
    expect(borradorIdDeTexto(null)).toBeNull();
    expect(borradorIdDeTexto('/borrador/no-es-uuid')).toBeNull();
  });
});
