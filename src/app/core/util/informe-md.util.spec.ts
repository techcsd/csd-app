import { construirInforme, limpiarInline, parsearMarkdown, pareceMarkdown, resumenInforme, rutaDeSeccion } from './informe-md.util';

// Formato REAL que arma SGC (`mdManana`/`mdEquipo`/`mdSemana` en agente-personal-informes.ts).
const MANANA = [
  '## Resumen de la mañana',
  'Buenos días, Xaviel. Esto es lo que tienes hoy:',
  '### Tu agenda',
  '- 9:00 a. m. · Reunión de obra (Torre Alpha)',
  '### Lo que debes entregar hoy',
  '- Parte diario — vence 4:00 p. m.',
  '### Atrasado',
  '- Informe semanal — vence (atrasado) 8:00 a. m.',
  '- Checklist del Kia — vence (atrasado) 8:00 a. m.',
  '### Tus recordatorios',
  'No tienes recordatorios para hoy.',
].join('\n\n').replace(/\n\n- /g, '\n- ');

const EQUIPO = [
  '## Mi equipo',
  '',
  'Xaviel, así empieza la semana tu equipo (48 personas):',
  '',
  '### Necesitan tu ayuda',
  '',
  '- Raykler Peña: 5 entregas atrasadas y 2 preguntas sin responder',
  '- Eva Ruiz: 2 entregas atrasadas',
  '',
  '46 personas sin novedades.',
].join('\n');

const SEMANA = [
  '## Mi semana',
  'Xaviel, este es el resumen de tu semana.',
  '### En números',
  '- Entregas cumplidas: 12',
  '- Entregas atrasadas: 3',
  '- Pendientes al cierre: 4',
  '### Lo que hiciste',
  '- Bitácoras: 5',
].join('\n');

const VIEJO_CON_TABLA = '## Mi equipo\n\nXaviel, así empieza:\n\n| Persona | Atrasadas |\n|---|---|\n| Raykler | 5 |\n\n### Atención\n\n- Raykler: 5 atrasadas\n- Eva: 2';

describe('informe-md (EM13)', () => {
  it('detecta informes y no mensajes normales', () => {
    expect(pareceMarkdown(MANANA)).toBe(true);
    expect(pareceMarkdown(VIEJO_CON_TABLA)).toBe(true);
    expect(pareceMarkdown('hola, mira - esto')).toBe(false);
    expect(pareceMarkdown(null)).toBe(false);
  });

  it('un informe viejo con tabla se convierte: ni `##` ni `|---|` en el resultado', () => {
    const b = parsearMarkdown(VIEJO_CON_TABLA);
    expect(b.map((x) => x.t)).toEqual(['h2', 'p', 'tabla', 'h3', 'ul']);
    expect(JSON.stringify(b)).not.toMatch(/##|\|---/);
    const v = construirInforme(VIEJO_CON_TABLA);
    expect(JSON.stringify(v)).not.toMatch(/##|\|---/);
  });

  it('mañana: título, saludo, atención con «Ir» y el conteo como número grande', () => {
    const v = construirInforme(MANANA);
    expect(v.titulo).toBe('Resumen de la mañana');
    expect(v.intro).toContain('Buenos días');
    expect(v.atencion.map((s) => s.titulo)).toEqual(['Lo que debes entregar hoy', 'Atrasado']);
    expect(v.atencion.every((s) => !!s.ir)).toBe(true);
    expect(v.cifras).toEqual([
      { valor: '1', etiqueta: 'Lo que debes entregar hoy' },
      { valor: '2', etiqueta: 'Atrasado' },
    ]);
    expect(v.resto.map((s) => s.titulo)).toEqual(['Tu agenda', 'Tus recordatorios']);
  });

  it('equipo: «Necesitan tu ayuda» es atención', () => {
    const v = construirInforme(EQUIPO);
    expect(v.atencion.map((s) => s.titulo)).toEqual(['Necesitan tu ayuda']);
    expect(v.cifras[0]).toEqual({ valor: '2', etiqueta: 'Necesitan tu ayuda' });
  });

  it('semana: «En números» da las cifras grandes (máx. 4) y no aparece como sección', () => {
    const v = construirInforme(SEMANA);
    expect(v.cifras).toEqual([
      { valor: '12', etiqueta: 'Entregas cumplidas' },
      { valor: '3', etiqueta: 'Entregas atrasadas' },
      { valor: '4', etiqueta: 'Pendientes al cierre' },
    ]);
    expect(v.resto.map((s) => s.titulo)).toEqual(['Lo que hiciste']);
  });

  it('el «Ir» de tickets va a la bandeja de reportes; el resto, a Mi agente', () => {
    expect(rutaDeSeccion('Tickets abiertos (RP)')).toContain('/admin/reportes');
    expect(rutaDeSeccion('Atrasado')).toBe('/mi-agente');
  });

  it('limpia el énfasis inline y resume para la lista de chats', () => {
    expect(limpiarInline('**5** entregas _atrasadas_')).toBe('5 entregas atrasadas');
    expect(resumenInforme(MANANA)).not.toContain('#');
    expect(resumenInforme('hola')).toBe('hola');
    expect(resumenInforme(null)).toBe('');
  });
});
