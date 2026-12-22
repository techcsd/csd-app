import {
  descripcionDesdeVoz,
  escaleraCrearReporte,
  esFirmaNoEncontrada,
  extensionAudio,
  causaDeFalloVoz,
  conReintentos,
  llenarSinPisar,
  resumenDeVoz,
  normalizarResultadoVoz,
  rutaAudioReporte,
} from './reporte-voz.util';

describe('normalizarResultadoVoz', () => {
  it('recorta asunto a 80, limita resumen a 5 y tipo desconocido cae a error', () => {
    const r = normalizarResultadoVoz({
      tipo: 'otro',
      asunto: 'x'.repeat(200),
      descripcion: 'Se cae al guardar',
      pantalla: 'Combustible',
      pasos: ['a', 'b'],
      impide_trabajar: true,
      resumen: ['1', '2', '3', '4', '5', '6', '7'],
    });
    expect(r?.tipo).toBe('error');
    expect(r?.asunto.length).toBe(80);
    expect(r?.resumen.length).toBe(5);
    expect(r?.impide_trabajar).toBe(true);
  });
  it('sin asunto ni descripción → null (cae a la transcripción)', () => {
    expect(normalizarResultadoVoz({ asunto: '  ', descripcion: '' })).toBeNull();
    expect(normalizarResultadoVoz(null)).toBeNull();
    expect(normalizarResultadoVoz('texto')).toBeNull();
  });
  it('ignora basura en pasos/resumen', () => {
    const r = normalizarResultadoVoz({ asunto: 'ok', pasos: [1, null, 'paso'], resumen: 'no es lista' });
    expect(r?.pasos).toEqual(['paso']);
    expect(r?.resumen).toEqual([]);
  });
});

describe('normalizarResultadoVoz — forma real de SGC', () => {
  it('desenvuelve {ok, reporte} y traduce bug→error, sugerencia→mejora, comentario→duda', () => {
    const base = { asunto: 'a', descripcion: 'd', pasos: [], resumen: [] };
    expect(normalizarResultadoVoz({ ok: true, reporte: { ...base, tipo: 'bug' } })?.tipo).toBe('error');
    expect(normalizarResultadoVoz({ ok: true, reporte: { ...base, tipo: 'sugerencia' } })?.tipo).toBe('mejora');
    expect(normalizarResultadoVoz({ ok: true, reporte: { ...base, tipo: 'comentario' } })?.tipo).toBe('duda');
  });
});

describe('resumenDeVoz', () => {
  it('acepta lista, objeto {resumen} y descarta lo demás', () => {
    expect(resumenDeVoz(['a', 'b'])).toEqual(['a', 'b']);
    expect(resumenDeVoz({ tipo: 'comentario', resumen: ['x'] })).toEqual(['x']);
    expect(resumenDeVoz({ resumen: [] })).toBeNull();
    expect(resumenDeVoz(null)).toBeNull();
    expect(resumenDeVoz('texto')).toBeNull();
  });
});

describe('descripcionDesdeVoz', () => {
  it('arma descripción + pantalla + pasos + impide', () => {
    const t = descripcionDesdeVoz({
      tipo: 'error', asunto: 'a', descripcion: 'No guarda', pantalla: 'Rutas', pasos: ['abrir', 'tocar'], impide_trabajar: true, resumen: [],
    });
    expect(t).toContain('No guarda');
    expect(t).toContain('Pantalla: Rutas');
    expect(t).toContain('1. abrir');
    expect(t).toContain('2. tocar');
    expect(t).toContain('impide trabajar');
  });
});

describe('llenarSinPisar', () => {
  it('conserva lo escrito y llena lo vacío', () => {
    expect(llenarSinPisar({ asunto: 'Mío', descripcion: '' }, { asunto: 'IA', descripcion: 'desc IA' })).toEqual({
      asunto: 'Mío',
      descripcion: 'desc IA',
    });
  });
});

describe('audio', () => {
  it('extensión por mime', () => {
    expect(extensionAudio('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionAudio('audio/mp4')).toBe('m4a');
    expect(extensionAudio('audio/ogg')).toBe('ogg');
    expect(extensionAudio('')).toBe('webm');
  });
  it('ruta <usuario>/<reporte>/voz-<uuid>.<ext>', () => {
    expect(rutaAudioReporte('u1', 'r1', 'abc', 'audio/mp4')).toBe('u1/r1/voz-abc.m4a');
  });
});

describe('escaleraCrearReporte (app vieja ↔ RPC nueva)', () => {
  const base = { p_id: 'id', p_tipo: 'error', p_asunto: 'a', p_descripcion: 'd', p_fotos: [] };
  it('sin voz: un solo paso, idéntico al de siempre', () => {
    expect(escaleraCrearReporte(base, null)).toEqual([base]);
  });
  it('con voz: completo → mínimo del contrato → sin audio; todos con el mismo p_id (idempotente)', () => {
    const e = escaleraCrearReporte(base, { blobPath: 'u/r/voz-1.webm', duracionSeg: 42, estado: 'pendiente', transcripcion: null, resumen: null });
    expect(e.length).toBe(3);
    expect(e[0]['p_origen']).toBeUndefined(); // el servidor lo deduce del audio
    expect(e[0]['p_voz_estado']).toBe('pendiente');
    expect(e[1]['p_audio_path']).toBe('u/r/voz-1.webm');
    expect(e[1]['p_origen']).toBeUndefined();
    expect(e[2]).toEqual(base);
    expect(new Set(e.map((x) => x['p_id'])).size).toBe(1);
  });
});

describe('escaleraCrearReporte — voz sin texto', () => {
  it('manda título y descripción VACÍOS al servidor actual y rellena solo el último escalón', () => {
    const base = { p_id: 'id', p_tipo: 'error', p_asunto: '', p_descripcion: '', p_fotos: [] };
    const e = escaleraCrearReporte(base, { blobPath: 'u/r/voz.webm', duracionSeg: 5, estado: 'pendiente', transcripcion: null, resumen: null });
    expect(e[0]['p_asunto']).toBe('');
    expect(e[0]['p_descripcion']).toBe('');
    expect(e[1]['p_descripcion']).toBe('');
    expect(String(e[2]['p_asunto'])).toContain('Reporte por voz');
    expect(String(e[2]['p_descripcion']).length).toBeGreaterThan(5);
  });
});

describe('causaDeFalloVoz', () => {
  it('403 sin_consentimiento_ia manda sobre el status', () => {
    expect(causaDeFalloVoz(403, 'sin_consentimiento_ia')).toBe('sin_consentimiento');
    expect(causaDeFalloVoz(403, null)).toBe('sin_consentimiento');
  });
  it('config, red y servicio', () => {
    expect(causaDeFalloVoz(503, null)).toBe('no_configurado');
    expect(causaDeFalloVoz(null, null)).toBe('sin_conexion');
    expect(causaDeFalloVoz(502, 'stt_failed')).toBe('servicio');
  });
});

describe('esFirmaNoEncontrada', () => {
  it('reconoce PGRST202 y el mensaje de schema cache', () => {
    expect(esFirmaNoEncontrada({ code: 'PGRST202' })).toBe(true);
    expect(esFirmaNoEncontrada({ message: 'Could not find the function sgc.crear_reporte_app(...) in the schema cache' })).toBe(true);
    expect(esFirmaNoEncontrada({ code: '23514', message: 'check' })).toBe(false);
    expect(esFirmaNoEncontrada(null)).toBe(false);
  });
});

describe('conReintentos (EM5)', () => {
  const sinEspera = () => Promise.resolve();
  it('devuelve al primer éxito y no sigue', async () => {
    let n = 0;
    const r = await conReintentos(async () => (++n === 2 ? 'ok' : null), 3, sinEspera);
    expect(r).toBe('ok');
    expect(n).toBe(2);
  });
  it('se rinde tras 3 intentos si la IA sigue fallando (incluye lanzamientos)', async () => {
    let n = 0;
    const r = await conReintentos<string>(async () => { n++; if (n === 2) throw new Error('x'); return null; }, 3, sinEspera);
    expect(r).toBeNull();
    expect(n).toBe(3);
  });
  it('«parar» corta sin reintentar', async () => {
    let n = 0;
    const r = await conReintentos<string>(async () => { n++; return 'parar'; }, 3, sinEspera);
    expect(r).toBeNull();
    expect(n).toBe(1);
  });
});
