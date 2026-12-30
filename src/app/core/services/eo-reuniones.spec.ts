import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoLockService } from './auto-lock.service';
import { AutosaveService } from './autosave.service';
import { DeepLinkService } from './deep-link.service';
import { PinService } from './pin.service';
import { ReunionesService } from './reuniones.service';
import { SessionService } from './session.service';
import { SupabaseService } from './supabase.service';
import { ToastService } from './toast.service';
import { UserContextService } from './user-context.service';
import { CatalogService } from '../sync/catalog.service';
import { AplazarSyncError, SyncService } from '../sync/sync.service';
import { I18nService } from '../i18n/i18n.service';
import { db } from '../db/app-db';

// EO5 — tras el PIN se vuelve a donde estaba; una grabación en curso manda.
describe('EO5 · bloqueo por PIN', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  async function bloquear(url: string) {
    const navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        AutoLockService,
        { provide: Router, useValue: { url, navigate } },
        { provide: SessionService, useValue: { unlocked: () => true, lock: vi.fn() } },
        { provide: PinService, useValue: { isSet: async () => true } },
        { provide: UserContextService, useValue: { checkActivo: async () => true } },
        { provide: ToastService, useValue: {} },
        { provide: AutosaveService, useValue: { flushAll: async () => {} } },
        { provide: I18nService, useValue: { t: (s: string) => s } },
      ],
    });
    const lock = TestBed.inject(AutoLockService) as unknown as { hiddenAt: number; maybeLock(): Promise<void> };
    lock.hiddenAt = Date.now() - 60_000;
    await lock.maybeLock();
    expect(navigate).toHaveBeenCalledWith(['/auth/pin']);
    return TestBed.inject(DeepLinkService);
  }

  it('sin grabación vuelve a la pantalla donde estaba', async () => {
    const dl = await bloquear('/tareas');
    expect(await dl.destinoTrasPin()).toBe('/tareas');
  });

  it('con grabación en curso va a /reuniones/grabar', async () => {
    const dl = await bloquear('/tareas');
    dl.registrarPrioritario(async () => '/reuniones/grabar');
    expect(await dl.destinoTrasPin()).toBe('/reuniones/grabar');
  });

  it('arranque en frío sin grabación: no hay destino (→ /home)', async () => {
    TestBed.configureTestingModule({});
    const dl = TestBed.inject(DeepLinkService);
    dl.registrarPrioritario(async () => null);
    expect(await dl.destinoTrasPin()).toBeNull();
  });
});

// EO4 — cada foto es su propia op; ninguna pisa a otra.
describe('EO4 · fotos de la reunión', () => {
  const enqueue = vi.fn();
  const handlers = new Map<string, (p: Record<string, unknown>, f: Record<string, string>) => Promise<void>>();
  const rpc = vi.fn();
  const move = vi.fn().mockResolvedValue({ error: null });
  let svc: ReunionesService;

  beforeEach(() => {
    enqueue.mockReset();
    rpc.mockReset();
    vi.spyOn(db.outbox, 'toArray').mockResolvedValue([] as never);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SyncService, useValue: { enqueue, register: (k: string, h: never) => handlers.set(k, h) } },
        { provide: SupabaseService, useValue: { client: { rpc, storage: { from: () => ({ move }) } } } },
        { provide: CatalogService, useValue: {} },
      ],
    });
    svc = TestBed.inject(ReunionesService);
  });

  it('3 fotos = 3 ops con id y ruta distintos', async () => {
    for (let i = 0; i < 3; i++) await svc.fotoAgregar({ reunionId: 'r1' }, new Blob(['x']));
    const ops = enqueue.mock.calls.map((c) => c[0]);
    expect(new Set(ops.map((o) => o.id)).size).toBe(3);
    expect(new Set(ops.map((o) => o.fotos[0].path)).size).toBe(3);
    expect(ops.every((o) => o.tipo_op === 'reunion_nota_foto')).toBe(true);
  });

  it('tope de 10 por reunión', async () => {
    await expect(svc.fotoAgregar({ reunionId: 'r1' }, new Blob(['x']), 10)).rejects.toThrow('10 fotos');
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('la foto tomada sin señal se mueve a la carpeta de la reunión', async () => {
    rpc.mockResolvedValue({ error: null });
    await handlers.get('reunion_nota_foto')!({ reunion_id: 'r1' }, { foto: 'nota/local-1/a.jpg' });
    expect(move).toHaveBeenCalledWith('nota/local-1/a.jpg', 'nota/r1/a.jpg');
    expect(rpc).toHaveBeenCalledWith('reunion_nota_foto_agregar', { p_reunion_id: 'r1', p_path: 'nota/r1/a.jpg' });
  });

  it('sin la RPC en el servidor la foto espera (no queda en error)', async () => {
    rpc.mockResolvedValue({ error: { code: 'PGRST202', message: 'Could not find the function' } });
    await expect(handlers.get('reunion_nota_foto')!({ reunion_id: 'r1' }, { foto: 'p' })).rejects.toBeInstanceOf(AplazarSyncError);
  });
});
