import { argsRecepcionItems, motivoPorDefecto, resolverConduceDeBorrador } from './recepcion';
import type { Conduce } from '../models/transporte.model';

const conduce = (id: string): Conduce => ({
  id,
  codigo: `REQ-${id}`,
  fecha: '2026-10-20',
  creado_en: '2026-10-20T10:00:00Z',
  creador: 'Raykler',
  estado: 'despachado',
  destino: 'Obra X',
  bodega: 'Almacén central',
  observaciones: null,
  foto_path: null,
  items: [],
});

describe('resolverConduceDeBorrador (CT5 — retomar recepción sin señal)', () => {
  it('usa la copia de la lista si el conduce sigue pendiente (online o cache fresco)', () => {
    const enLista = conduce('a1');
    const snapshot = conduce('a1');
    const r = resolverConduceDeBorrador('a1', snapshot, [enLista, conduce('a2')], true);
    expect(r).toBe(enLista); // la de la lista, no el snapshot
  });

  it('offline y sin match en la lista: usa el snapshot guardado (no descarta)', () => {
    const snapshot = conduce('a1');
    const r = resolverConduceDeBorrador('a1', snapshot, [conduce('a2')], false);
    expect(r).toBe(snapshot);
  });

  it('online y sin match en la lista: el servidor confirma que ya no está pendiente → null', () => {
    const snapshot = conduce('a1');
    const r = resolverConduceDeBorrador('a1', snapshot, [conduce('a2')], true);
    expect(r).toBeNull();
  });

  it('offline, sin match y sin snapshot (borrador anterior a CT5): no hay nada que ofrecer', () => {
    const r = resolverConduceDeBorrador('a1', null, [conduce('a2')], false);
    expect(r).toBeNull();
  });

  it('lista vacía (típico arranque offline sin cache): el snapshot salva el borrador', () => {
    const snapshot = conduce('a1');
    const r = resolverConduceDeBorrador('a1', snapshot, [], false);
    expect(r).toBe(snapshot);
  });
});

describe('argsRecepcionItems (EC9 — recepción por excepción)', () => {
  const items = [
    { detalle_id: 'a', cantidad_recibida: 10, faltante_motivo: null },
    { detalle_id: 'b', cantidad_recibida: 3, faltante_motivo: 'de_menos' as const },
  ];

  it('completo → p_recibido_completo=true y SIN líneas (el servidor rechaza ambas a la vez)', () => {
    expect(argsRecepcionItems(items, true, null)).toEqual({ p_items: null, p_recibido_completo: true });
  });

  it('faltantes → manda líneas con motivo y la foto solo en las líneas con motivo', () => {
    const r = argsRecepcionItems(items, false, 'x/falt.jpg') as { p_items: { faltante_foto_path: string | null }[]; p_recibido_completo: boolean };
    expect(r.p_recibido_completo).toBe(false);
    expect(r.p_items[0].faltante_foto_path).toBeNull();
    expect(r.p_items[1].faltante_foto_path).toBe('x/falt.jpg');
  });

  it('op encolada por una versión vieja (completo == null) → NO manda el parámetro nuevo', () => {
    const r = argsRecepcionItems(items, null, null);
    expect('p_recibido_completo' in r).toBe(false);
    expect(r.p_items).toEqual([
      { detalle_id: 'a', cantidad_recibida: 10 },
      { detalle_id: 'b', cantidad_recibida: 3 },
    ]);
  });

  it('degradación (servidor sin la migración): con completo=true cae a las líneas precargadas, sin claves nuevas', () => {
    const full = [{ detalle_id: 'a', cantidad_recibida: 10 }, { detalle_id: 'b', cantidad_recibida: 5 }];
    const r = argsRecepcionItems(full, true, null, false);
    expect('p_recibido_completo' in r).toBe(false);
    expect(r.p_items).toEqual(full);
  });

  it('degradación con faltantes: quita faltante_motivo/foto (el servidor viejo no las conoce)', () => {
    const r = argsRecepcionItems(items, false, 'x.jpg', false);
    expect(r.p_items).toEqual([
      { detalle_id: 'a', cantidad_recibida: 10 },
      { detalle_id: 'b', cantidad_recibida: 3 },
    ]);
  });

  it('motivo por defecto: 0 recibido = no llegó; si no, de menos', () => {
    expect(motivoPorDefecto(0)).toBe('no_llego');
    expect(motivoPorDefecto(2)).toBe('de_menos');
  });
});
