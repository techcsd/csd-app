import { describe, expect, it } from 'vitest';
import { agruparPorDia, claveDia, normalizarRespuesta } from './calendario.model';

describe('calendario.model (EK2)', () => {
  it('acepta la forma arreglo y la forma {eventos, cuenta}', () => {
    const a = normalizarRespuesta([{ id: '1', capa: 'google', titulo: 'Reunión', inicio: '2026-12-18T14:00:00Z' }]);
    expect(a.eventos).toHaveLength(1);
    expect(a.cuenta.estado).toBe('desconocido');
    const b = normalizarRespuesta({ eventos: [{ id: '2', capa: 'sgc', titulo: 'Entrega', inicio: '2026-12-19T12:00:00Z' }], cuenta: { estado: 'no_empresa' } });
    expect(b.cuenta.estado).toBe('no_empresa');
  });

  it('un evento privado de Google solo muestra «Ocupado»', () => {
    const r = normalizarRespuesta([{ id: '1', capa: 'google', titulo: 'Médico', lugar: 'Clínica', privado: true, inicio: '2026-12-18T14:00:00Z' }]);
    expect(r.eventos[0].titulo).toBe('Ocupado');
    expect(r.eventos[0].lugar).toBeNull();
  });

  it('descarta filas sin id/inicio y capa desconocida cae a sgc', () => {
    const r = normalizarRespuesta([{ titulo: 'x' }, { id: '3', capa: 'rara', inicio: '2026-12-18T10:00:00Z' }]);
    expect(r.eventos).toHaveLength(1);
    expect(r.eventos[0].capa).toBe('sgc');
  });

  it('agrupa por día local, ordenado', () => {
    const g = agruparPorDia([
      { id: 'b', capa: 'sgc', titulo: 'B', inicio: new Date(2026, 11, 19, 9).toISOString(), fin: null, todo_dia: false, lugar: null, meet_url: null, ruta: null, privado: false, asistentes: 0, organizador: null },
      { id: 'a', capa: 'sgc', titulo: 'A', inicio: new Date(2026, 11, 18, 9).toISOString(), fin: null, todo_dia: false, lugar: null, meet_url: null, ruta: null, privado: false, asistentes: 0, organizador: null },
    ]);
    expect(g.map((x) => x.dia)).toEqual([claveDia(new Date(2026, 11, 18, 9).toISOString()), claveDia(new Date(2026, 11, 19, 9).toISOString())]);
  });
});
