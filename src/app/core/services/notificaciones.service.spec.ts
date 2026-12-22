import { notifAppRoute } from './notificaciones.service';

describe('notifAppRoute — DL4 (PROMPT 139)', () => {
  it('wa_recordatorio → /compa con la pregunta de pendientes precargada', () => {
    expect(notifAppRoute({ tipo: 'wa_recordatorio', ruta: null })).toBe(
      `/compa?q=${encodeURIComponent('¿Qué me falta de los grupos?')}`,
    );
  });

  it('wa_recap → /compa con la pregunta de recap precargada', () => {
    expect(notifAppRoute({ tipo: 'wa_recap', ruta: null })).toBe(
      `/compa?q=${encodeURIComponent('¿Qué se decidió ayer en mis grupos?')}`,
    );
  });

  it('tipo desconocido sin ruta → /home (sin regresión)', () => {
    expect(notifAppRoute({ tipo: 'algo_que_no_existe', ruta: null })).toBe('/home');
  });
});

describe('notifAppRoute — ED4 (veto de personal)', () => {
  it('aviso "Persona vetada" (ruta web /proyectos/personal/vetados) → lista de personal de la app', () => {
    expect(notifAppRoute({ tipo: 'alerta', ruta: '/proyectos/personal/vetados' })).toBe('/proyectos/personal');
  });
});

describe('notifAppRoute — ED15 (resumen de agentes de Raykler)', () => {
  it('agente_resumen → /resumen-dia', () => {
    expect(notifAppRoute({ tipo: 'agente_resumen', ruta: null })).toBe('/resumen-dia');
  });
});

describe('notifAppRoute — EM17 (elemento exacto)', () => {
  const ID = '3f2c9b1e-5a4d-4e6f-8a7b-1c2d3e4f5a6b';
  it('aviso de reporte nuevo abre ese reporte, no solo el módulo', () => {
    expect(notifAppRoute({ tipo: 'reporte_nuevo', ruta: `/admin/reportes?id=${ID}` })).toBe(`/admin/reportes?id=${ID}`);
  });
  it('pendientes de cierre y conduce con id llegan a su pantalla de la app', () => {
    expect(notifAppRoute({ tipo: 'alerta', ruta: '/inventario/pendientes-cierre' })).toBe('/transporte/conduces-por-cerrar');
    expect(notifAppRoute({ tipo: 'alerta', ruta: `/inventario/conduces/${ID}` })).toBe(`/transporte/conduce-detalle/${ID}`);
  });
});
