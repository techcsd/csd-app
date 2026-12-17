import { formatearDuracion } from './duracion';

describe('formatearDuracion (EJ1)', () => {
  it('menos de una hora → minutos', () => {
    expect(formatearDuracion(0)).toBe('0 min');
    expect(formatearDuracion(45)).toBe('45 min');
  });
  it('horas y minutos', () => {
    expect(formatearDuracion(333)).toBe('5 h 33 min');
    expect(formatearDuracion(88)).toBe('1 h 28 min');
    expect(formatearDuracion(120)).toBe('2 h');
  });
  it('días y horas', () => {
    expect(formatearDuracion(1440 * 2 + 180)).toBe('2 d 3 h');
    expect(formatearDuracion(1440)).toBe('1 d');
  });
  it('valores inválidos → raya', () => {
    expect(formatearDuracion(null)).toBe('—');
    expect(formatearDuracion('')).toBe('—');
    expect(formatearDuracion(-5)).toBe('—');
    expect(formatearDuracion('abc')).toBe('—');
  });
});
