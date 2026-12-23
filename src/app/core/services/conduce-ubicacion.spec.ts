import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CatalogService } from '../sync/catalog.service';
import { SyncService } from '../sync/sync.service';
import { I18nService } from '../i18n/i18n.service';
import { LocalStore } from './local-store.service';
import { AudioNotasService } from './audio-notas.service';
import { AyudanteService } from './ayudante.service';
import { ConducesService } from './conduces.service';
import { SolicitudesService } from './solicitudes.service';
import { SupabaseService } from './supabase.service';

// EB-09 — contrato de SGC: la ubicación de ORIGEN se fija DESPUÉS de crear el conduce / aprobar la requisición
// con `conduce_fijar_ubicacion_origen(p_salida_id, p_ubicacion_id)` (no hay parámetro nuevo en crear_conduce_*).
type Res = { data: unknown; error: { code?: string; message?: string } | null };
const SALIDA = 's0000000-0000-0000-0000-000000000001';
const UBIC = 'u0000000-0000-0000-0000-000000000001';

const almacen = new Map<string, string>(); // LocalStore simulado

function montar(rpcs: Record<string, Res> = {}) {
  almacen.clear();
  const llamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const handlers: Record<string, (p: Record<string, unknown>, f: Record<string, string>) => Promise<void>> = {};
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    llamadas.push({ fn, args });
    return rpcs[fn] ?? { data: null, error: null };
  });
  const client = {
    rpc,
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ insert: async () => ({ error: null }), update: () => ({ eq: async () => ({ error: null }) }) }),
  };
  TestBed.configureTestingModule({
    providers: [
      ConducesService,
      SolicitudesService,
      { provide: SupabaseService, useValue: { client } },
      {
        provide: CatalogService,
        useValue: { refresh: vi.fn(), invalidate: vi.fn(async () => undefined), invalidatePrefix: vi.fn(), fetchedAt: vi.fn(), refreshDetailed: vi.fn() },
      },
      {
        provide: SyncService,
        useValue: {
          enqueue: vi.fn(async () => undefined),
          register: (k: string, h: never) => {
            handlers[k] = h;
          },
        },
      },
      { provide: I18nService, useValue: { t: (s: string) => s } },
      {
        provide: LocalStore,
        useValue: {
          get: async (k: string) => almacen.get(k) ?? null,
          set: async (k: string, v: string) => void almacen.set(k, v),
          remove: async (k: string) => void almacen.delete(k),
        },
      },
      { provide: AudioNotasService, useValue: {} },
      { provide: AyudanteService, useValue: {} },
    ],
  });
  return { conduces: TestBed.inject(ConducesService), solicitudes: TestBed.inject(SolicitudesService), handlers, llamadas };
}

const base = { id: SALIDA, fecha: '2026-11-29', bodega_id: 'b1', proyecto_id: null, observaciones: null, vehiculo_id: null, items: [] };

describe('conduce_simple / conduce_transportista: ubicación de origen encadenada (EB-09)', () => {
  it('con ubicación: crea y LUEGO fija la ubicación, con el id de la salida y args por nombre', async () => {
    const { handlers, llamadas } = montar();
    await handlers['conduce_simple']({ ...base, ubicacion_origen_id: UBIC }, {});
    const fns = llamadas.map((l) => l.fn);
    expect(fns[0]).toBe('crear_conduce_simple');
    const i = fns.indexOf('conduce_fijar_ubicacion_origen');
    expect(i).toBeGreaterThan(0);
    expect(llamadas[i].args).toEqual({ p_salida_id: SALIDA, p_ubicacion_id: UBIC });
    // y la creación NO lleva el parámetro (SGC no lo añadió: evita el overload ambiguo)
    expect(llamadas[0].args).not.toHaveProperty('p_ubicacion_origen_id');
  });
  it('transportista: igual', async () => {
    const { handlers, llamadas } = montar();
    await handlers['conduce_transportista']({ ...base, ubicacion_origen_id: UBIC }, {});
    expect(llamadas.map((l) => l.fn)).toContain('conduce_fijar_ubicacion_origen');
  });
  it('sin ubicación: NO se llama (comportamiento de siempre)', async () => {
    const { handlers, llamadas } = montar();
    await handlers['conduce_simple']({ ...base, ubicacion_origen_id: null }, {});
    expect(llamadas.map((l) => l.fn)).not.toContain('conduce_fijar_ubicacion_origen');
  });
  it('23514 (inactiva / ya publicado): falla PERMANENTE (el outbox lo conserva como «sistema»)', async () => {
    const { handlers } = montar({
      conduce_fijar_ubicacion_origen: {
        data: null,
        error: { code: '23514', message: 'La ubicacion de origen no pertenece al almacen de origen del conduce o esta inactiva.' },
      },
    });
    await expect(handlers['conduce_simple']({ ...base, ubicacion_origen_id: UBIC }, {})).rejects.toMatchObject({ code: '23514' });
  });
  it('error de red: se reintenta (no es permanente)', async () => {
    const { handlers } = montar({ conduce_fijar_ubicacion_origen: { data: null, error: { message: 'Failed to fetch' } } });
    await expect(handlers['conduce_simple']({ ...base, ubicacion_origen_id: UBIC }, {})).rejects.not.toMatchObject({ code: '23514' });
  });
});

describe('aprobarRequisicion: ubicación de origen (EB-09)', () => {
  const input = { id: 'r1', bodegaId: 'b1', fecha: '2026-11-29', items: [] };
  it('con ubicación: usa la salida que devuelve aprobar_requisicion para fijarla', async () => {
    const { solicitudes, llamadas } = montar({ aprobar_requisicion: { data: SALIDA, error: null } });
    const r = await solicitudes.aprobarRequisicion({ ...input, ubicacionOrigenId: UBIC });
    expect(r.errorUbicacion).toBeNull();
    expect(llamadas.map((l) => l.fn)).toEqual(['aprobar_requisicion', 'conduce_fijar_ubicacion_origen']);
    expect(llamadas[1].args).toEqual({ p_salida_id: SALIDA, p_ubicacion_id: UBIC });
  });
  it('sin ubicación: no llama a fijar', async () => {
    const a = montar({ aprobar_requisicion: { data: SALIDA, error: null } });
    await a.solicitudes.aprobarRequisicion(input);
    expect(a.llamadas.map((l) => l.fn)).toEqual(['aprobar_requisicion']);
  });
  it('sin salida (no despachó nada): no llama a fijar', async () => {
    const b = montar({ aprobar_requisicion: { data: null, error: null } });
    await b.solicitudes.aprobarRequisicion({ ...input, ubicacionOrigenId: UBIC });
    expect(b.llamadas.map((l) => l.fn)).toEqual(['aprobar_requisicion']);
    // …y lo avisa: la ubicación elegida no se descarta en silencio (queda para el conduce de despacho)
    const rb = await b.solicitudes.aprobarRequisicion({ ...input, ubicacionOrigenId: UBIC });
    expect(rb.ubicacionPendiente).toBe(true);
    expect(rb.errorUbicacion).toBeNull();
    // …y se recuerda (almacén + ubicación) para PRECARGARLA al despachar; al emitir el conduce se olvida
    expect(await b.solicitudes.ubicacionDespacho('r1')).toEqual({ bodegaId: 'b1', ubicacionId: UBIC });
    await b.solicitudes.olvidarUbicacionDespacho('r1');
    expect(await b.solicitudes.ubicacionDespacho('r1')).toBeNull();
  });
  it('si fijar falla, la aprobación YA ocurrió: NO lanza y devuelve el motivo', async () => {
    const { solicitudes } = montar({
      aprobar_requisicion: { data: SALIDA, error: null },
      conduce_fijar_ubicacion_origen: { data: null, error: { code: '23514', message: 'inactiva' } },
    });
    const r = await solicitudes.aprobarRequisicion({ ...input, ubicacionOrigenId: UBIC });
    expect(r.errorUbicacion).toBe('inactiva');
  });
  it('si aprobar falla, lanza y no intenta fijar', async () => {
    const { solicitudes, llamadas } = montar({ aprobar_requisicion: { data: null, error: { message: 'sin stock' } } });
    await expect(solicitudes.aprobarRequisicion({ ...input, ubicacionOrigenId: UBIC })).rejects.toThrow('sin stock');
    expect(llamadas.map((l) => l.fn)).toEqual(['aprobar_requisicion']);
  });
});

describe('fijar ubicación: P0002 (conduce no encontrado) es permanente (EB-09)', () => {
  it('llega como HTTP 500 pero NO se reintenta para siempre', async () => {
    const { handlers } = montar({ conduce_fijar_ubicacion_origen: { data: null, error: { code: 'P0002', message: 'Conduce no encontrado o sin acceso' } } });
    await expect(handlers['conduce_simple']({ ...base, ubicacion_origen_id: UBIC }, {})).rejects.toMatchObject({ code: 'P0002', kind: 'no-encontrado' });
  });
});

describe('EM11.5: vincular un conduce suelto al aprobar', () => {
  const REQ = 'r0000000-0000-0000-0000-000000000001';
  it('conducesSueltos llama conduces_sin_vincular con la obra', async () => {
    const { conduces, llamadas } = montar({ conduces_sin_vincular: { data: [{ id: SALIDA, fecha: '2026-12-22' }], error: null } });
    const r = await conduces.conducesSueltos('p1');
    expect(llamadas[0]).toEqual({ fn: 'conduces_sin_vincular', args: { p_proyecto_id: 'p1' } });
    expect(r).toHaveLength(1);
  });
  it('conducesSueltos degrada a [] si la RPC falla', async () => {
    const { conduces } = montar({ conduces_sin_vincular: { data: null, error: { message: 'x' } } });
    expect(await conduces.conducesSueltos(null)).toEqual([]);
  });
  it('vincularConduceSuelto usa requisicion_vincular_conduce con args por nombre', async () => {
    const { conduces, llamadas } = montar();
    await conduces.vincularConduceSuelto(REQ, SALIDA);
    expect(llamadas[0]).toEqual({ fn: 'requisicion_vincular_conduce', args: { p_solicitud_id: REQ, p_salida_id: SALIDA } });
  });
  it('vincularConduceSuelto propaga el error del servidor (sin permiso)', async () => {
    const { conduces } = montar({ requisicion_vincular_conduce: { data: null, error: { message: 'No tienes permiso para vincular conduces a la requisición.' } } });
    await expect(conduces.vincularConduceSuelto(REQ, SALIDA)).rejects.toThrow('No tienes permiso');
  });
});
