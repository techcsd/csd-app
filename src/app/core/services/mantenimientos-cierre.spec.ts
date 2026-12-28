import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MantenimientosService } from './mantenimientos.service';
import { SupabaseService } from './supabase.service';
import { SyncService } from '../sync/sync.service';
import { CatalogService } from '../sync/catalog.service';
import { AudioNotasService } from './audio-notas.service';
import { I18nService } from '../i18n/i18n.service';

// EN1 — un cierre encolado sin señal conserva la lectura y el «próximo a los».
function montar(rpc = vi.fn().mockResolvedValue({ error: null })) {
  const handlers = new Map<string, (p: Record<string, unknown>, f: Record<string, string>) => Promise<void>>();
  const enqueue = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: SupabaseService, useValue: { client: { rpc } } },
      { provide: SyncService, useValue: { register: (t: string, h: never) => handlers.set(t, h), enqueue } },
      { provide: CatalogService, useValue: { invalidate: vi.fn() } },
      { provide: AudioNotasService, useValue: {} },
      { provide: I18nService, useValue: { t: (s: string) => s } },
    ],
  });
  return { svc: TestBed.inject(MantenimientosService), handlers, enqueue, rpc };
}

const cierre = { id: 'm1', vehiculoId: 'v1', km: 17421, proximo: 23000, costo: null, proveedor: null, notas: 'Aceite', fotos: [], placa: 'L1' };

describe('cierre de mantenimiento en la cola', () => {
  it('conserva el km y lo manda al RPC', async () => {
    const { svc, handlers, enqueue, rpc } = montar();
    await svc.enqueueCierre(cierre);
    const payload = enqueue.mock.calls[0][0].payload;
    expect(payload).toMatchObject({ km: 17421, proximo: 23000 });
    await handlers.get('mantenimiento_cierre')!(payload, {});
    expect(rpc).toHaveBeenCalledWith('completar_mantenimiento_app', expect.objectContaining({ p_km: 17421, p_proximo: 23000 }));
  });

  it('sin «próximo a los» no manda el parámetro nuevo', async () => {
    const { svc, handlers, enqueue, rpc } = montar();
    await svc.enqueueCierre({ ...cierre, proximo: null });
    await handlers.get('mantenimiento_cierre')!(enqueue.mock.calls[0][0].payload, {});
    expect(Object.keys(rpc.mock.calls[0][1])).not.toContain('p_proximo');
  });

  it('si el servidor aún no lo acepta, envía sin él y lo deja en las notas', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ error: { code: 'PGRST202' } }).mockResolvedValue({ error: null });
    const { svc, handlers, enqueue } = montar(rpc);
    await svc.enqueueCierre(cierre);
    await handlers.get('mantenimiento_cierre')!(enqueue.mock.calls[0][0].payload, {});
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_km: 17421, p_notas: 'Aceite · Próximo mantenimiento a los: 23000 km' });
    expect(Object.keys(rpc.mock.calls[1][1])).not.toContain('p_proximo');
  });
});
