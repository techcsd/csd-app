import { Agente, AgenteHallazgo, etiquetaEstadoTarea, etiquetaOrigenTarea } from './agentes.model';
import { hallazgosDeAmbito } from '../../pages/agentes/resumen-dia/resumen-dia';

describe('agentes.model — tolerancia a valores nuevos (ED15/ED19)', () => {
  it('estado conocido → etiqueta en español', () => {
    expect(etiquetaEstadoTarea('en_codigo')).toBe('Escribiendo código');
  });
  it('estado nuevo/desconocido → se devuelve tal cual, sin lanzar', () => {
    expect(etiquetaEstadoTarea('estado_del_futuro')).toBe('estado_del_futuro');
    expect(etiquetaEstadoTarea(null)).toBe('');
    expect(etiquetaEstadoTarea(undefined)).toBe('');
  });
  it('origen xaviel conocido; desconocido tal cual', () => {
    expect(etiquetaOrigenTarea('xaviel')).toBe('Tarea de Xaviel');
    expect(etiquetaOrigenTarea('otro_origen')).toBe('otro_origen');
  });
});

describe('hallazgosDeAmbito (Resumen del día)', () => {
  const ag = (id: string, ambito: string): Agente => ({
    id, clave: 'x_' + id, nombre: id, rol: '', nivel_max: 1, activo: true, ambito,
  });
  const h = (id: string, agente_id: string, severidad: AgenteHallazgo['severidad'], creado_en: string): AgenteHallazgo => ({
    id, agente_id, severidad, titulo: id, detalle: null, origen: null, estado: 'abierto', creado_en,
  });

  it('solo flota/inventario, críticos primero y luego por fecha desc', () => {
    const agentes = [ag('f', 'flota'), ag('i', 'inventario'), ag('s', 'sistema')];
    const out = hallazgosDeAmbito(
      [h('a', 'f', 'media', '2026-12-01T08:00:00Z'), h('b', 'i', 'critica', '2026-11-30T08:00:00Z'), h('c', 's', 'critica', '2026-12-01T09:00:00Z'), h('d', 'f', 'media', '2026-12-01T10:00:00Z')],
      agentes,
    );
    expect(out.map((x) => x.id)).toEqual(['b', 'd', 'a']);
  });
  it('agente con ámbito desconocido o ausente se ignora (no lanza)', () => {
    expect(hallazgosDeAmbito([h('a', 'z', 'alta', '2026-12-01T08:00:00Z')], [ag('z', 'nuevo_ambito')])).toEqual([]);
  });
});
