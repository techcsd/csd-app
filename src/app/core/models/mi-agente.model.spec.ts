import { describe, expect, it } from 'vitest';
import { ajustesAServidor, normalizarEquipoDetalle, normalizarEquipo, normalizarPanel } from './mi-agente.model';
import { normalizarEvento } from './calendario.model';

// Forma REAL de `sgc.agente_mi_panel()` en prod (18-dic-2026).
const PANEL = {
  agente: {
    usuario_id: 'u1',
    activo: true,
    pausado: true,
    ajustes: {
      canales: { campana: true, push: true, correo: false, whatsapp: false },
      silencio: { desde: '20:00', hasta: '06:00', domingo: false },
      hora_reportes: null,
      avisos_mensajes_en: 'csd_app',
      recordar_evento_min: 30,
    },
  },
  entregas: [
    { id: 'e1', nombre: 'Parte semanal', frecuencia: 'semanal', detector: 'bitacora', periodo: '2026-12-14', vence_at: '2026-12-19T22:00:00Z', estado: 'atrasado', entregado_at: null },
  ],
  recordatorios: [{ id: 'r1', texto: 'Llamar a Juan', cuando: new Date(Date.now() + 30 * 60_000).toISOString(), repetir: null, origen: 'usuario', estado: 'pendiente' }],
  solicitudes: [
    { id: 's1', de_usuario: 'u1', de_nombre: 'Yo', para_usuario: 'u2', para_nombre: 'Ana', pregunta: '¿Listo?', estado: 'abierta', respuesta: null, created_at: '2026-12-18T10:00:00Z' },
    { id: 's2', de_usuario: 'u3', de_nombre: 'Luis', para_usuario: 'u1', para_nombre: 'Yo', pregunta: '¿Y el informe?', estado: 'abierta', respuesta: null, created_at: '2026-12-18T11:00:00Z' },
  ],
  informes: [{ id: 'i1', tipo: 'semana', periodo: '2026-12-14', created_at: '2026-12-18T12:00:00Z', pdf_path: 'x/y.pdf' }],
  contadores: { por_entregar: 0, atrasadas: 1, recordatorios: 1, preguntas: 1 },
};

describe('normalizarPanel (contrato real de agente_mi_panel)', () => {
  const p = normalizarPanel(PANEL, 'u1');

  it('lee entregas (vence_at) y permite «Ya lo entregué» mientras siga abierta', () => {
    expect(p.entregables).toHaveLength(1);
    expect(p.entregables[0].limite).toBe('2026-12-19T22:00:00Z');
    expect(p.entregables[0].manual).toBe(true);
  });
  it('aplana ajustes anidados y el avisos_mensajes_en del servidor', () => {
    expect(p.ajustes.pausado).toBe(true);
    expect(p.ajustes.silencio_desde).toBe('20:00');
    expect(p.ajustes.silencio_domingo).toBe(false);
    expect(p.ajustes.avisos_mensajes_en).toBe('app');
    expect(p.ajustes.recordar_eventos_min).toBe(30);
  });
  it('dirección de las preguntas según quién soy', () => {
    expect(p.solicitudes.find((s) => s.id === 's1')?.direccion).toBe('saliente');
    expect(p.solicitudes.find((s) => s.id === 's2')?.direccion).toBe('entrante');
  });
  it('«Ahora»: una entrega atrasada gana', () => {
    expect(p.ahora?.entrega_id).toBe('e1');
  });
  it('informes sin contenido (se lee aparte) pero con PDF', () => {
    expect(p.informes[0].contenido_md).toBe('');
    expect(p.informes[0].pdf_path).toBe('x/y.pdf');
  });
});

describe('normalizarEquipo (arreglo)', () => {
  it('suma preguntas sin responder y renombra entregadas_semana', () => {
    const e = normalizarEquipo([
      { usuario_id: 'a', nombre: 'A', entregadas_semana: 2, pendientes: 1, atrasadas: 0, preguntas_sin_respuesta: 1 },
      { usuario_id: 'b', nombre: 'B', entregadas_semana: 0, pendientes: 0, atrasadas: 3, preguntas_sin_respuesta: 2 },
    ]);
    expect(e.miembros[0].entregadas).toBe(2);
    expect(e.preguntas_sin_respuesta).toBe(3);
  });
  it('[] = no soy jefe', () => expect(normalizarEquipo([]).miembros).toHaveLength(0));
});

describe('ajustesAServidor', () => {
  const actual = { canales: { campana: true, push: true, correo: false, whatsapp: false }, silencio: { desde: '19:00', hasta: '06:30', domingo: true } };
  it('manda silencio completo y conserva canales ajenos a la UI', () => {
    const a = ajustesAServidor({ silencio_desde: '21:00' }, actual) as { silencio: Record<string, unknown> };
    expect(a.silencio).toEqual({ desde: '21:00', hasta: '06:30', domingo: true });
    const c = ajustesAServidor({ canales: { push: false, correo: true } }, actual) as { canales: Record<string, unknown> };
    expect(c.canales).toEqual({ campana: true, push: false, correo: true, whatsapp: false });
  });
  it('traduce avisos al valor del servidor', () => {
    expect(ajustesAServidor({ avisos_mensajes_en: 'chat' }, {})).toEqual({ avisos_mensajes_en: 'csd_chat' });
    expect(ajustesAServidor({ avisos_mensajes_en: 'app' }, {})).toEqual({ avisos_mensajes_en: 'csd_app' });
  });
});

describe('calendario_mis_eventos (columnas reales)', () => {
  it('todo_el_dia, enlace y ref_tabla/ref_id', () => {
    const e = normalizarEvento({ id: 'reunion:1', capa: 'sgc', titulo: 'Junta', inicio: '2026-12-19T14:00:00Z', todo_el_dia: true, enlace: 'https://meet.google.com/x', ref_tabla: 'reuniones', ref_id: 'abc' });
    expect(e.todo_dia).toBe(true);
    expect(e.meet_url).toBe('https://meet.google.com/x');
    expect(e.ruta).toBe('/reuniones/abc');
  });
});

import { agruparEntregas as agruparEM, normalizarEntrega as normEM } from './mi-agente.model';
describe('agruparEntregas (EM-H2)', () => {
  it('10 entregas de la misma plantilla = una fila con contador de atrasadas y ruta', () => {
    const es = Array.from({ length: 10 }, (_, i) =>
      normEM({ id: `e${i}`, nombre: 'Reportes de soporte sin responder (más de 48 h)', estado: i < 3 ? 'atrasado' : 'pendiente', vence_at: `2026-12-${10 + i}T20:00:00Z`, ruta: '/admin/reportes', detector: 'manual' }),
    );
    const g = agruparEM(es);
    expect(g).toHaveLength(1);
    expect(g[0].atrasadas).toBe(3);
    expect(g[0].pendientes).toBe(10);
    expect(g[0].ruta).toBe('/admin/reportes');
    expect(g[0].proxima).toBe('2026-12-10T20:00:00Z');
    expect(g[0].estado).toBe('atrasado');
  });
});

describe('normalizarEquipoDetalle (EN3)', () => {
  it('lee la forma de agente_equipo_detalle', () => {
    const d = normalizarEquipoDetalle({
      atrasadas: [{ entrega_id: 'a', nombre: 'Checklist', vence_at: '2026-12-27T10:00:00Z', vehiculo: 'Kia · L1' }],
      hoy: [],
      recordado_hoy: true,
    });
    expect(d.atrasadas).toEqual([{ id: 'a', nombre: 'Checklist', limite: '2026-12-27T10:00:00Z', vehiculo: 'Kia · L1' }]);
    expect(d.hoy).toEqual([]);
    expect(d.recordadoHoy).toBe(true);
  });
});
