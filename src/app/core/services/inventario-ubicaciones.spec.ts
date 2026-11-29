import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CatalogService } from '../sync/catalog.service';
import { SyncService } from '../sync/sync.service';
import { InventarioService } from './inventario.service';
import { SupabaseService } from './supabase.service';

const B = 'b0000000-0000-0000-0000-000000000001';
const A = 'a0000000-0000-0000-0000-000000000001';
const U1 = 'u0000000-0000-0000-0000-000000000001';
const U2 = 'u0000000-0000-0000-0000-000000000002';

type Res = { data: unknown; error: { code?: string; message?: string } | null };

function montar(rpcs: Record<string, Res>, cache: unknown = null, fetchedAt: number | null = null) {
  const llamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    llamadas.push({ fn, args });
    return rpcs[fn] ?? { data: null, error: null };
  });
  // mismo contrato que CatalogService.refreshDetailed: si el loader falla, devuelve la caché
  const catalog = {
    refresh: vi.fn(),
    fetchedAt: vi.fn(async () => fetchedAt),
    refreshDetailed: vi.fn(async (_t: string, loader: () => Promise<unknown>) => {
      try {
        return { data: await loader(), failed: false, fromCache: false };
      } catch {
        return { data: cache, failed: true, fromCache: cache !== null };
      }
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      InventarioService,
      { provide: SupabaseService, useValue: { client: { rpc } } },
      { provide: CatalogService, useValue: catalog },
      { provide: SyncService, useValue: { register: vi.fn() } },
    ],
  });
  return { s: TestBed.inject(InventarioService), llamadas };
}

const fila = (id: string | null, nombre: string, cantidad: number, principal = false, implicita = false) => ({
  ubicacion_id: id,
  odoo_location_id: 1,
  nombre,
  ruta: null,
  principal,
  cantidad,
  implicita,
});

describe('InventarioService.stockPorUbicacion (EB-09)', () => {
  it('la cifra del almacén = suma de sus ubicaciones (caso ARNES: 26 + 4 = 30)', async () => {
    const { s, llamadas } = montar({
      stock_por_bodega_ubicacion: { data: [fila(U1, 'WH/Almacén principal', 26, true), fila(U2, 'TA/Existencias', 4)], error: null },
    });
    const r = await s.stockPorUbicacion(A, B);
    expect(r?.total).toBe(30);
    expect(r?.filas).toHaveLength(2);
    expect(r?.desdeCache).toBe(false);
    expect(llamadas[0]).toEqual({ fn: 'stock_por_bodega_ubicacion', args: { p_articulo: A, p_bodega: B } });
  });

  it('almacén sin subdivisiones: 1 fila implícita con el total (igual que hoy)', async () => {
    const { s } = montar({ stock_por_bodega_ubicacion: { data: [fila(null, 'Bodega Central', 12, true, true)], error: null } });
    const r = await s.stockPorUbicacion(A, B);
    expect(r?.total).toBe(12);
    expect(r?.filas[0].implicita).toBe(true);
  });

  it('cantidades numéricas como texto (numeric de Postgres) se convierten', async () => {
    const { s } = montar({ stock_por_bodega_ubicacion: { data: [{ ...fila(U1, 'x', 0), cantidad: '7.50' }], error: null } });
    expect((await s.stockPorUbicacion(A, B))?.total).toBe(7.5);
  });

  it('offline/error: usa la caché y avisa la hora (no se muestra como cifra actual)', async () => {
    const guardado = [fila(U1, 'WH/Almacén principal', 26, true)];
    const hora = new Date('2026-11-28T10:30:00').getTime();
    const { s } = montar({ stock_por_bodega_ubicacion: { data: null, error: { code: '500', message: 'boom' } } }, guardado, hora);
    const r = await s.stockPorUbicacion(A, B);
    expect(r?.desdeCache).toBe(true);
    expect(r?.at).toBe(hora);
    expect(r?.total).toBe(26);
  });

  it('error sin caché: null (la UI muestra «sin verificar»)', async () => {
    const { s } = montar({ stock_por_bodega_ubicacion: { data: null, error: { code: 'PGRST202', message: 'nf' } } });
    expect(await s.stockPorUbicacion(A, B)).toBeNull();
  });

  it('sin artículo o sin bodega: null sin llamar al servidor', async () => {
    const { s, llamadas } = montar({});
    expect(await s.stockPorUbicacion('', B)).toBeNull();
    expect(await s.stockPorUbicacion(A, '')).toBeNull();
    expect(llamadas).toHaveLength(0);
  });
});

describe('InventarioService.stockArticuloBodega con ubicación (EB-09)', () => {
  it('con ubicación elegida devuelve la cifra de ESA ubicación', async () => {
    const { s } = montar({
      stock_por_bodega_ubicacion: { data: [fila(U1, 'WH/Almacén principal', 26, true), fila(U2, 'TA/Existencias', 4)], error: null },
    });
    expect((await s.stockArticuloBodega(A, B, U2))?.cantidad).toBe(4);
    expect((await s.stockArticuloBodega(A, B, U1))?.cantidad).toBe(26);
  });
  it('ubicación sin fila → 0 (no la tiene)', async () => {
    const { s } = montar({ stock_por_bodega_ubicacion: { data: [fila(U1, 'x', 5)], error: null } });
    expect((await s.stockArticuloBodega(A, B, U2))?.cantidad).toBe(0);
  });
  it('sin ubicación: camino clásico (stock_articulo_bodega), sin tocar el contrato nuevo', async () => {
    const { s, llamadas } = montar({ stock_articulo_bodega: { data: [{ cantidad: 9, unidad: 'u' }], error: null } });
    expect(await s.stockArticuloBodega(A, B)).toEqual({ cantidad: 9, unidad: 'u' });
    expect(llamadas.map((l) => l.fn)).toEqual(['stock_articulo_bodega']);
  });
});

describe('InventarioService.aplicarConteoFisico con ubicación (EB-09)', () => {
  const ITEMS = [{ articulo_id: A, cantidad_contada: 5 }];
  it('sin ubicación: abrir NO manda p_ubicacion_id (firma de siempre)', async () => {
    const { s, llamadas } = montar({ conteo_fisico_abrir: { data: 'C1', error: null }, conteo_fisico_aplicar: { data: { ajustados: 1 }, error: null } });
    await s.aplicarConteoFisico({ bodegaId: B, items: ITEMS, motivo: 'm' });
    expect(llamadas[0].fn).toBe('conteo_fisico_abrir');
    expect('p_ubicacion_id' in llamadas[0].args).toBe(false);
  });
  it('con ubicación: abrir manda p_ubicacion_id', async () => {
    const { s, llamadas } = montar({ conteo_fisico_abrir: { data: 'C1', error: null }, conteo_fisico_aplicar: { data: { ajustados: 1 }, error: null } });
    await s.aplicarConteoFisico({ bodegaId: B, ubicacionId: U2, items: ITEMS, motivo: 'm' });
    expect(llamadas[0].args['p_ubicacion_id']).toBe(U2);
  });
});

// EB — el error de ubicación inactiva/ajena (check_violation 23514) tiene mensaje claro y el registro se conserva
import { esErrorUbicacion } from '../util/outbox-categoria';
import { outboxCategoria } from '../util/outbox-categoria';
describe('esErrorUbicacion / categoría (EB)', () => {
  it('reconoce el texto real del servidor (sin tilde) y variantes', () => {
    expect(esErrorUbicacion('La ubicacion de origen no pertenece al almacen de origen del conduce o esta inactiva.')).toBe(true);
    expect(esErrorUbicacion('La ubicacion de destino no pertenece al almacen de la entrada o esta inactiva.')).toBe(true);
    expect(esErrorUbicacion('La ubicación está inactiva')).toBe(true);
  });
  it('no confunde otros errores', () => {
    expect(esErrorUbicacion('violates check constraint foo')).toBe(false);
    expect(esErrorUbicacion(null)).toBe(false);
    expect(esErrorUbicacion('Solo hay 3 unidades')).toBe(false);
  });
  it('23514 sigue siendo «sistema»: se conserva y no ofrece Descartar', () => {
    expect(outboxCategoria({ estado: 'error', error_kind: 'referencia', error_code: '23514', error_campo: undefined, permanente: true })).toBe('sistema');
  });
});

// EB — regresión hallada en el teléfono: la ubicación elegida debe VIAJAR en el payload del outbox (salida y entrada)
describe('enqueueSalida / enqueueEntrada llevan la ubicación en el payload (EB-09)', () => {
  function montarOutbox() {
    const enqueue = vi.fn(async () => undefined);
    const handlers: Record<string, (p: Record<string, unknown>, f: Record<string, string>) => Promise<void>> = {};
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    TestBed.configureTestingModule({
      providers: [
        InventarioService,
        { provide: SupabaseService, useValue: { client: { rpc, from: () => ({ insert: async () => ({ error: null }) }) } } },
        { provide: CatalogService, useValue: { refresh: vi.fn(), fetchedAt: vi.fn(), refreshDetailed: vi.fn() } },
        { provide: SyncService, useValue: { enqueue, register: (k: string, h: never) => { handlers[k] = h; } } },
      ],
    });
    return { s: TestBed.inject(InventarioService), enqueue, handlers, rpc };
  }
  const base = { bodegaId: B, items: [{ articulo_id: A, cantidad: 1 }], foto: null };

  it('salida con ubicación: payload.ubicacion_origen_id', async () => {
    const { s, enqueue } = montarOutbox();
    await s.enqueueSalida({ ...base, proyectoId: null, motivo: 'm', ubicacionOrigenId: U2 });
    expect((enqueue.mock.calls[0] as unknown as [{ payload: Record<string, unknown> }])[0].payload['ubicacion_origen_id']).toBe(U2);
  });
  it('entrada con ubicación: payload.ubicacion_destino_id', async () => {
    const { s, enqueue } = montarOutbox();
    await s.enqueueEntrada({ ...base, referencia: 'Compra local', ubicacionDestinoId: U2 });
    expect((enqueue.mock.calls[0] as unknown as [{ payload: Record<string, unknown> }])[0].payload['ubicacion_destino_id']).toBe(U2);
  });
  it('sin ubicación: null en el payload y el RPC NO recibe el parámetro (firma de siempre)', async () => {
    const { s, enqueue, handlers, rpc } = montarOutbox();
    await s.enqueueEntrada({ ...base, referencia: 'Compra local' });
    const payload = (enqueue.mock.calls[0] as unknown as [{ payload: Record<string, unknown> }])[0].payload;
    expect(payload['ubicacion_destino_id']).toBeNull();
    await handlers['inv_entrada'](payload, {});
    expect((rpc.mock.calls[0] as unknown as [string, Record<string, unknown>])[1]).not.toHaveProperty('p_ubicacion_destino_id');
  });
  it('el handler manda la ubicación por nombre cuando existe (entrada y salida)', async () => {
    const { handlers, rpc } = montarOutbox();
    await handlers['inv_entrada']({ id: 'x', bodega_id: B, items: [], capturado_en: 't', ubicacion_destino_id: U2 }, {});
    await handlers['inv_salida']({ id: 'y', bodega_id: B, items: [], capturado_en: 't', ubicacion_origen_id: U1 }, {});
    expect((rpc.mock.calls[0] as unknown as [string, Record<string, unknown>])[1]['p_ubicacion_destino_id']).toBe(U2);
    expect((rpc.mock.calls[1] as unknown as [string, Record<string, unknown>])[1]['p_ubicacion_origen_id']).toBe(U1);
  });
});

describe('InventarioService.mapaUbicaciones (EB-09)', () => {
  function montarMapa(filas: unknown[] | null) {
    const catalog = { refresh: vi.fn(async (_k: string, loader: () => Promise<unknown>) => { try { return await loader(); } catch { return filas; } }), fetchedAt: vi.fn(), refreshDetailed: vi.fn() };
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order']) q[m] = () => q;
    q['then'] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok);
    TestBed.configureTestingModule({
      providers: [
        InventarioService,
        { provide: SupabaseService, useValue: { client: { from: () => q, rpc: vi.fn() } } },
        { provide: CatalogService, useValue: catalog },
        { provide: SyncService, useValue: { register: vi.fn() } },
      ],
    });
    return TestBed.inject(InventarioService);
  }
  const u = (id: string, bodega: string, principal = false) => ({ id, bodega_id: bodega, nombre: id, ruta: null, principal, activa: true });

  it('agrupa por almacén; los almacenes sin subdivisiones no aparecen', async () => {
    const s = montarMapa([u('a', 'B1', true), u('b', 'B1'), u('c', 'B2', true)]);
    const m = await s.mapaUbicaciones();
    expect(m['B1'].map((x) => x.id)).toEqual(['a', 'b']);
    expect(m['B2']).toHaveLength(1);
    expect(m['B3']).toBeUndefined();
  });
  it('sin datos (tabla ausente / offline sin caché): {} sin romper', async () => {
    expect(await montarMapa(null).mapaUbicaciones()).toEqual({});
  });
});
