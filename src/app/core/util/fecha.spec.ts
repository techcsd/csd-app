import { describe, expect, it } from 'vitest';
import { etiquetaDiaChat, formatFechaMedia, vistoChat } from './fecha';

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

describe('etiquetaDiaChat con fecha sin hora (EG)', () => {
  it('el dia de hoy como YYYY-MM-DD es Hoy, no Ayer', () => {
    const d = new Date();
    const hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(etiquetaDiaChat(hoy)).toBe('Hoy');
  });
});

describe('vistoChat (EM7)', () => {
  it('hoy, ayer y fecha antigua usan claves distintas', () => {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    expect(vistoChat(new Date().toISOString())?.clave).toBe('visto a las {hora}');
    expect(vistoChat(ayer.toISOString())?.clave).toBe('visto ayer a las {hora}');
    expect(vistoChat('2026-01-15T15:00:00Z')?.clave).toBe('visto el {fecha}');
  });

  it('sin fecha válida no hay texto', () => {
    expect(vistoChat(null)).toBeNull();
    expect(vistoChat('nada')).toBeNull();
  });
});
