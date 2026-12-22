import { TestBed } from '@angular/core/testing';
import { Router, RouterStateSnapshot, UrlTree, ActivatedRouteSnapshot } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeepLinkService } from '../services/deep-link.service';
import { LocalStore } from '../services/local-store.service';
import { PinService } from '../services/pin.service';
import { SessionService } from '../services/session.service';
import { pinGuard } from './pin.guard';
import { pinOpcionalGuard } from './pin-opcional.guard';

// EM7 — CSD Chat: PIN opcional y apagado por defecto. CSD App: PIN obligatorio (sin cambios).
const mem = new Map<string, string>();
const store = {
  get: async (k: string) => mem.get(k) ?? null,
  set: async (k: string, v: string) => void mem.set(k, v),
  remove: async (k: string) => void mem.delete(k),
};
const state = { url: '/chats' } as RouterStateSnapshot;
const route = {} as ActivatedRouteSnapshot;

function montar(unlocked = false) {
  const markUnlocked = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      PinService,
      { provide: LocalStore, useValue: store },
      { provide: SessionService, useValue: { unlocked: () => unlocked, markUnlocked } },
      { provide: DeepLinkService, useValue: { guardar: vi.fn() } },
      { provide: Router, useValue: { createUrlTree: (c: string[]) => ({ ruta: c[0] }) as unknown as UrlTree } },
    ],
  });
  return { pin: TestBed.inject(PinService), markUnlocked };
}
const correr = (g: typeof pinGuard) => TestBed.runInInjectionContext(() => g(route, state)) as Promise<boolean | { ruta: string }>;

describe('pinOpcionalGuard (CSD Chat)', () => {
  beforeEach(() => {
    mem.clear();
    TestBed.resetTestingModule();
  });

  it('sin PIN guardado entra directo (apagado por defecto)', async () => {
    const { markUnlocked } = montar();
    expect(await correr(pinOpcionalGuard)).toBe(true);
    expect(markUnlocked).toHaveBeenCalled();
  });

  it('quien ya tenía PIN lo sigue usando hasta apagarlo', async () => {
    const { pin } = montar();
    await pin.setPin('1234');
    expect(await correr(pinOpcionalGuard)).toEqual({ ruta: '/auth/pin' });
  });

  it('al apagar «Pedir PIN al abrir» entra directo y el PIN se borra', async () => {
    const { pin } = montar();
    await pin.setPin('1234');
    await pin.chatDesactivarPin();
    expect(await pin.isSet()).toBe(false);
    expect(await correr(pinOpcionalGuard)).toBe(true);
  });

  it('al encender de nuevo se vuelve a pedir en cuanto existe el PIN', async () => {
    const { pin } = montar();
    await pin.chatDesactivarPin();
    await pin.chatActivarPin();
    expect(await pin.chatRequierePin()).toBe(false); // aún sin PIN: no hay nada que pedir
    await pin.setPin('4321');
    expect(await correr(pinOpcionalGuard)).toEqual({ ruta: '/auth/pin' });
  });

  it('ya desbloqueado en este arranque pasa sin consultar nada', async () => {
    montar(true);
    expect(await correr(pinOpcionalGuard)).toBe(true);
  });
});

describe('pinGuard (CSD App, sin cambios)', () => {
  beforeEach(() => {
    mem.clear();
    TestBed.resetTestingModule();
  });

  it('sin PIN obliga a crearlo', async () => {
    montar();
    expect(await correr(pinGuard)).toEqual({ ruta: '/auth/pin-setup' });
  });

  it('con PIN lo pide al abrir', async () => {
    const { pin } = montar();
    await pin.setPin('1234');
    expect(await correr(pinGuard)).toEqual({ ruta: '/auth/pin' });
  });
});
