import { describe, expect, it } from 'vitest';
import { esEventoCorto } from './calendario';
import type { EventoCalendario } from '../../core/models/calendario.model';

const ev = (p: Partial<EventoCalendario>): EventoCalendario => ({
  id: '1', capa: 'google', titulo: 'x', inicio: '2026-12-22T14:00:00Z', fin: '2026-12-22T14:30:00Z',
  todo_dia: false, lugar: null, meet_url: null, ruta: null, privado: false, asistentes: 0, organizador: null, ...p,
});

describe('calendario EM8', () => {
  it('eventos de ≤45 min son cortos; largos, sin fin y todo el día no', () => {
    expect(esEventoCorto(ev({}))).toBe(true);
    expect(esEventoCorto(ev({ fin: '2026-12-22T16:00:00Z' }))).toBe(false);
    expect(esEventoCorto(ev({ fin: null }))).toBe(false);
    expect(esEventoCorto(ev({ todo_dia: true }))).toBe(false);
  });
});
