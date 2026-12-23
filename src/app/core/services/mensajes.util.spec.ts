import { aplicarBorrado, enLineaOtros, esBorrado, estadoUltimo, filtrarConversaciones, obrasDe, previaConversacion, ultimoEsMio } from './mensajes.util';
import type { Conversacion, Mensaje } from './mensajes.service';

const conv = (o: Partial<Conversacion>): Conversacion => ({
  id: 'c', tipo: 'directa', nombre: 'X', ultimo_mensaje: 'hola', ultimo_at: null, no_leidos: 0, otro_usuario_id: null, ...o,
});
const msg = (o: Partial<Mensaje>): Mensaje => ({
  id: 'm', autor_id: 'a', autor_nombre: 'A', contenido: 'hola', archivo_path: 'p', archivo_nombre: 'n', archivo_mime: 'image/png', created_at: '2026-12-23T10:00:00Z', ...o,
});

describe('mensajes.util', () => {
  it('aplicarBorrado limpia contenido y adjuntos', () => {
    const m = aplicarBorrado(msg({ deleted_at: '2026-12-23T11:00:00Z', tipo: 'audio', duracion_seg: 5 }));
    expect(esBorrado(m)).toBe(true);
    expect(m.contenido).toBeNull();
    expect(m.archivo_path).toBeNull();
    expect(m.archivo_mime).toBeNull();
    expect(m.duracion_seg).toBeNull();
    expect(m.tipo).toBe('texto');
  });
  it('aplicarBorrado no toca un mensaje vivo', () => {
    const m = msg({});
    expect(aplicarBorrado(m)).toBe(m);
  });
  it('previaConversacion usa «Mensaje eliminado»', () => {
    const t = (k: string) => k;
    expect(previaConversacion(conv({ ultimo_deleted_at: 'x', ultimo_mensaje: null }), t)).toBe('Mensaje eliminado');
    expect(previaConversacion(conv({}), t)).toBe('hola');
  });
  it('obrasDe deduplica y ordena', () => {
    const l = [conv({ proyecto_id: 'b', proyecto_nombre: 'Zeta' }), conv({ proyecto_id: 'a', proyecto_nombre: 'Alfa' }), conv({ proyecto_id: 'b', proyecto_nombre: 'Zeta' }), conv({})];
    expect(obrasDe(l).map((o) => o.id)).toEqual(['a', 'b']);
  });
  it('filtrarConversaciones por obras y obra concreta', () => {
    const l = [conv({ id: '1', proyecto_id: 'a' }), conv({ id: '2', proyecto_id: 'b' }), conv({ id: '3' })];
    const texto = (c: Conversacion) => c.nombre ?? '';
    expect(filtrarConversaciones(l, { chip: 'obras', obraId: null, q: '', texto }).map((c) => c.id)).toEqual(['1', '2']);
    expect(filtrarConversaciones(l, { chip: 'obras', obraId: 'b', q: '', texto }).map((c) => c.id)).toEqual(['2']);
    expect(filtrarConversaciones(l, { chip: 'todos', obraId: 'b', q: '', texto }).length).toBe(3);
  });
  it('filtrarConversaciones no leídos, grupos y texto', () => {
    const l = [conv({ id: '1', no_leidos: 2 }), conv({ id: '2', tipo: 'grupo', nombre: 'Obra Norte' })];
    const texto = (c: Conversacion) => c.nombre ?? '';
    expect(filtrarConversaciones(l, { chip: 'no_leidos', obraId: null, q: '', texto }).map((c) => c.id)).toEqual(['1']);
    expect(filtrarConversaciones(l, { chip: 'grupos', obraId: null, q: '', texto }).map((c) => c.id)).toEqual(['2']);
    expect(filtrarConversaciones(l, { chip: 'todos', obraId: null, q: 'norte', texto }).map((c) => c.id)).toEqual(['2']);
  });
  it('estadoUltimo', () => {
    const at = '2026-12-23T10:00:00Z';
    const r = (read: string | null, del: string | null) => [{ usuario_id: 'u', nombre: 'U', last_read_at: read, last_delivered_at: del }];
    expect(estadoUltimo([], at)).toBe('enviado');
    expect(estadoUltimo(r(null, null), at)).toBe('enviado');
    expect(estadoUltimo(r(null, '2026-12-23T10:01:00Z'), at)).toBe('entregado');
    expect(estadoUltimo(r('2026-12-23T10:02:00Z', '2026-12-23T10:02:00Z'), at)).toBe('leido');
  });
  it('ultimoEsMio ignora borrados y otros autores', () => {
    expect(ultimoEsMio(conv({ ultimo_autor_id: 'yo' }), 'yo')).toBe(true);
    expect(ultimoEsMio(conv({ ultimo_autor_id: 'otro' }), 'yo')).toBe(false);
    expect(ultimoEsMio(conv({ ultimo_autor_id: 'yo', ultimo_deleted_at: 'x' }), 'yo')).toBe(false);
    // «Mi agente» guarda sus mensajes con autor_id = yo: nunca se pinta el check
    expect(ultimoEsMio(conv({ ultimo_autor_id: 'yo', tipo: 'agente' }), 'yo')).toBe(false);
  });
  it('enLineaOtros excluye al propio usuario', () => {
    expect(enLineaOtros(['yo', 'a', 'a'], 'yo')).toEqual(['a']);
  });
});
