import { describe, expect, it } from 'vitest';
import { formatFechaMedia } from './fecha';

describe('formatFechaMedia (EG-H1)', () => {
  it('una fecha sin hora no retrocede un día (2026-10-20 → 20 oct, no 19)', () => {
    expect(formatFechaMedia('2026-10-20')).toBe('20 oct 2026');
    expect(formatFechaMedia('2026-01-01')).toBe('1 ene 2026');
    expect(formatFechaMedia('2026-12-31')).toBe('31 dic 2026');
  });
  it('vacío o inválido → raya', () => {
    expect(formatFechaMedia(null)).toBe('—');
    expect(formatFechaMedia('')).toBe('—');
    expect(formatFechaMedia('no-es-fecha')).toBe('—');
  });
  it('un timestamp con hora sigue formateándose', () => {
    expect(formatFechaMedia('2026-10-20T15:00:00')).toBe('20 oct 2026');
  });
});
