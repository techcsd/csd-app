import {
  accionesDeRecuperacion,
  agregarParte,
  estadoLimite,
  fmtCrono,
  marcarSubida,
  necesitaRecuperar,
  nombreHablante,
  parseAnalisis,
  parseTranscripcion,
  pendientesDeSubir,
  resumenSubida,
  rutaParte,
  sumaSegundos,
} from './grabacion-reunion.util';
import { GrabacionLocal } from '../models/grabacion-reunion.model';

const rec = (o: Partial<GrabacionLocal> = {}): GrabacionLocal => ({
  id: 'g1',
  titulo: 'x',
  proyectoId: null,
  reunionIdExistente: null,
  participantes: [],
  avisoAt: '2026-12-16T10:00:00Z',
  estado: 'grabando',
  inicio: 0,
  partes: [],
  marcadores: [],
  duracionSeg: 600,
  backend: 'nativo',
  ...o,
});

describe('EJ4 — cola de partes', () => {
  it('agregarParte es idempotente por orden y ordena', () => {
    let p = agregarParte([], { orden: 1, segundos: 300 });
    p = agregarParte(p, { orden: 0, segundos: 300 });
    p = agregarParte(p, { orden: 1, segundos: 301 });
    expect(p.map((x) => x.orden)).toEqual([0, 1]);
    expect(p[1].segundos).toBe(301);
  });

  it('conserva «subida» al reenviar el mismo trozo', () => {
    let p = agregarParte([], { orden: 0, segundos: 300 });
    p = marcarSubida(p, 0);
    p = agregarParte(p, { orden: 0, segundos: 300 });
    expect(p[0].subida).toBe(true);
  });

  it('pendientes y resumen de subida', () => {
    let p = [0, 1, 2].reduce((acc, o) => agregarParte(acc, { orden: o, segundos: 300 }), [] as ReturnType<typeof agregarParte>);
    p = marcarSubida(p, 0);
    expect(pendientesDeSubir(p).map((x) => x.orden)).toEqual([1, 2]);
    expect(resumenSubida(p)).toEqual({ subidas: 1, total: 3, completo: false });
    expect(resumenSubida(marcarSubida(marcarSubida(p, 1), 2)).completo).toBe(true);
    expect(sumaSegundos(p)).toBe(900);
    expect(resumenSubida([]).completo).toBe(false);
  });

  it('ruta del objeto: <grabacion>/<orden>.<ext>', () => {
    expect(rutaParte('abc', 3)).toBe('abc/3.m4a');
    expect(rutaParte('abc', 0, '.webm')).toBe('abc/0.webm');
  });
});

describe('EJ4 — cronómetro y límites', () => {
  it('formatea mm:ss y h:mm:ss', () => {
    expect(fmtCrono(42 * 60 + 17)).toBe('42:17');
    expect(fmtCrono(5)).toBe('0:05');
    expect(fmtCrono(3723)).toBe('1:02:03');
    expect(fmtCrono(-3)).toBe('0:00');
  });
  it('avisa a las 2 h 45 min y corta a las 3 h', () => {
    expect(estadoLimite(2 * 3600)).toBe('ok');
    expect(estadoLimite(2 * 3600 + 45 * 60)).toBe('aviso');
    expect(estadoLimite(3 * 3600)).toBe('limite');
  });
});

describe('EJ4 — recuperación', () => {
  it('servicio nativo vivo → se puede continuar', () => {
    expect(accionesDeRecuperacion(rec({ estado: 'grabando', partes: [{ orden: 0, segundos: 300, subida: false }] }), true)).toEqual(['continuar', 'terminar_y_subir']);
  });
  it('interrumpida con audio → terminar y subir o descartar', () => {
    expect(accionesDeRecuperacion(rec({ estado: 'interrumpida', partes: [{ orden: 0, segundos: 300, subida: false }] }), false)).toEqual(['terminar_y_subir', 'descartar']);
  });
  it('sin audio útil → solo descartar', () => {
    expect(accionesDeRecuperacion(rec({ estado: 'interrumpida', duracionSeg: 1 }), false)).toEqual(['descartar']);
  });
  it('ya encolada → no pide recuperar', () => {
    expect(accionesDeRecuperacion(rec({ estado: 'subiendo' }), false)).toEqual(['ya_en_cola']);
    expect(necesitaRecuperar(rec({ estado: 'subiendo' }))).toBe(false);
    expect(necesitaRecuperar(rec({ estado: 'interrumpida' }))).toBe(true);
    expect(necesitaRecuperar(rec({ estado: 'lista' }))).toBe(false);
  });
});

describe('EJ4 — parser del analisis de la IA', () => {
  it('JSON completo', () => {
    const a = parseAnalisis({
      resumen_corto: 'Se acordó X',
      acuerdos: [{ texto: 'Pedir cemento', responsable_nombre: 'Raykler', responsable_id: 'u1', fecha: '2026-12-20T00:00:00Z', segundo: 125.4 }],
      decisiones: ['Seguir con el vaciado'],
      sugerencias: [{ tipo: 'requisicion', titulo: 'Cemento' }],
      cronologia: [{ segundo: '60', titulo: 'Inicio' }],
    });
    expect(a.acuerdos?.[0]).toMatchObject({ texto: 'Pedir cemento', fecha: '2026-12-20', segundo: 125 });
    expect(a.cronologia?.[0].segundo).toBe(60);
    expect(a.sugerencias?.[0].tipo).toBe('requisicion');
  });
  it('acepta texto JSON y tolera basura', () => {
    expect(parseAnalisis('{"resumen_corto":"hola"}').resumen_corto).toBe('hola');
    expect(parseAnalisis('no es json')).toEqual({});
    expect(parseAnalisis(null)).toEqual({});
    const a = parseAnalisis({ acuerdos: [{ sin: 'texto' }, 5, null], decisiones: 'no lista', fecha: 1 });
    expect(a.acuerdos).toEqual([]);
    expect(a.decisiones).toEqual([]);
  });
  it('descarta fechas con formato raro', () => {
    expect(parseAnalisis({ acuerdos: [{ texto: 'a', fecha: 'mañana' }] }).acuerdos?.[0].fecha).toBeNull();
  });
  it('transcripción ordenada y sin renglones vacíos', () => {
    const t = parseTranscripcion([{ segundo: 30, texto: 'b' }, { segundo: 5, texto: ' a ' }, { segundo: 9, texto: '  ' }, 3]);
    expect(t.map((x) => x.texto)).toEqual(['a', 'b']);
    expect(parseTranscripcion('x')).toEqual([]);
  });
  it('nombre del hablante: el puesto o «Persona N»', () => {
    expect(nombreHablante('Persona 1', { 'Persona 1': 'Raykler' })).toBe('Raykler');
    expect(nombreHablante('Persona 2', {})).toBe('Persona 2');
    expect(nombreHablante(null, null)).toBe('');
  });
});
