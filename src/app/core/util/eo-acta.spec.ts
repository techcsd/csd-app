import { describe, expect, it } from 'vitest';
import { parseAnalisis } from './grabacion-reunion.util';

describe('EO10 · acta ampliada', () => {
  it('lee puntos_por_bloque y responsable_estado', () => {
    const a = parseAnalisis({
      puntos_por_bloque: [{ desde_seg: 300, titulo: 'CRM', puntos: ['uno', { texto: 'dos' }] }],
      acuerdos: [{ texto: 'x', responsable_estado: 'por_confirmar' }],
    });
    expect(a.puntos_por_bloque).toEqual([{ segundo: 300, titulo: 'CRM', puntos: ['uno', 'dos'] }]);
    expect(a.acuerdos?.[0].responsable_estado).toBe('por_confirmar');
  });
  it('un acta vieja queda como hoy', () => {
    expect(parseAnalisis({ resumen_corto: 'x' }).puntos_por_bloque).toEqual([]);
  });
});
