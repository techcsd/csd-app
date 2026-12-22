import { describe, expect, it } from 'vitest';
import { iniciales, tonoAvatar } from './avatar';

describe('avatar (EM7)', () => {
  it('iniciales', () => {
    expect(iniciales('Raykler Peña')).toBe('RP');
    expect(iniciales('  ana  ')).toBe('A');
    expect(iniciales('Juan Carlos de la Cruz')).toBe('JC');
    expect(iniciales(null)).toBe('?');
  });
  it('tono estable y en rango', () => {
    expect(tonoAvatar('Raykler Peña')).toBe(tonoAvatar(' raykler peña '));
    for (const n of ['a', 'Bernabel Ortiz', 'Mi agente', '']) {
      const t = tonoAvatar(n);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(8);
    }
  });
});
