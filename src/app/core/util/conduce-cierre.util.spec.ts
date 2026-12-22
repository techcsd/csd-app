import { fechaMomentoValida, filaPorCerrar, motivoCierreValido, motivoMomentoValido } from './conduce-cierre.util';

describe('conduce-cierre.util (EL3.4)', () => {
  it('el motivo exige 5 caracteres sin contar los bordes', () => {
    expect(motivoCierreValido('')).toBe(false);
    expect(motivoCierreValido(null)).toBe(false);
    expect(motivoCierreValido('  ab  ')).toBe(false);
    expect(motivoCierreValido('abcd ')).toBe(false);
    expect(motivoCierreValido(' abcde ')).toBe(true);
  });

  it('filaPorCerrar tolera columnas faltantes', () => {
    const f = filaPorCerrar({ id: 'abcdef12-0000', created_at: '2026-12-01T00:00:00Z' });
    expect(f.codigo).toBe('ABCDEF12');
    expect(f.dias_abierto).toBe(0);
    expect(f.despachante).toBeNull();
    expect(f.tiene_confirmaciones).toBe(false);
  });

  it('filaPorCerrar conserva lo que trae el servidor', () => {
    const f = filaPorCerrar({
      id: 'x1', codigo: 'CND-9', created_at: 'c', dias_abierto: 12, estado: 'despachado',
      despachante: 'Ana', destino_texto: 'Torre Alpha', tiene_confirmaciones: true,
    });
    expect(f).toMatchObject({ codigo: 'CND-9', dias_abierto: 12, despachante: 'Ana', destino_texto: 'Torre Alpha', tiene_confirmaciones: true });
  });
});

describe('cierre «en su momento» (EM11.4)', () => {
  it('motivo de al menos 10 caracteres', () => {
    expect(motivoMomentoValido('ya llegó')).toBe(false);
    expect(motivoMomentoValido('  ya fueron recibidos en obra ')).toBe(true);
  });
  it('la fecha real no puede ser futura ni mal formada', () => {
    expect(fechaMomentoValida('2026-12-10', '2026-12-22')).toBe(true);
    expect(fechaMomentoValida('2026-12-22', '2026-12-22')).toBe(true);
    expect(fechaMomentoValida('2026-12-23', '2026-12-22')).toBe(false);
    expect(fechaMomentoValida('22/12/2026', '2026-12-22')).toBe(false);
    expect(fechaMomentoValida('', '2026-12-22')).toBe(false);
  });
});
