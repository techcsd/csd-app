import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { pinGuard } from './pin.guard';
import { alquilerPinGuard } from './module.guard';
import { SessionService } from '../services/session.service';
import { PinService } from '../services/pin.service';
import { DeepLinkService } from '../services/deep-link.service';
import { UserContextService } from '../services/user-context.service';
import { routes } from '../../app.routes';
import { visibleHomeTiles } from '../../pages/home/home';

/** EM10 — la persona externa (rol alquiler_externo) solo ve Alquiler: menú, rutas y PIN. */
function montar(externo: boolean) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: UserContextService, useValue: { esAlquilerExterno: () => externo } },
      { provide: SessionService, useValue: { unlocked: () => false } },
      { provide: PinService, useValue: { isSet: vi.fn().mockResolvedValue(true) } },
      { provide: DeepLinkService, useValue: { guardar: vi.fn() } },
    ],
  });
}
const state = (url: string) => ({ url }) as never;
const correr = (g: typeof pinGuard, url: string) => TestBed.runInInjectionContext(() => g({} as never, state(url)));

/** Un ctx de prueba: todo falso salvo lo que se indica. */
function ctxFalso(on: Record<string, unknown>): UserContextService {
  return new Proxy({}, { get: (_t, p: string) => (p in on ? on[p] : () => false) }) as unknown as UserContextService;
}

describe('EM10 — usuario externo de alquiler', () => {
  it('pinGuard: abre /alquiler SIN PIN y devuelve a /alquiler lo demás', async () => {
    montar(true);
    expect(await correr(pinGuard, '/alquiler')).toBe(true);
    expect(await correr(pinGuard, '/alquiler/abc/reporte?fecha=2026-12-22')).toBe(true);
    const router = TestBed.inject(Router);
    for (const url of ['/home', '/mensajes', '/mi-agente', '/calendario', '/compa', '/transporte', '/perfil', '/buscador']) {
      const r = await correr(pinGuard, url);
      expect(r instanceof UrlTree).toBe(true);
      expect(router.serializeUrl(r as UrlTree)).toBe('/alquiler');
    }
  });

  it('alquilerPinGuard: el externo no pasa por el PIN; el personal sí', async () => {
    montar(true);
    expect(await correr(alquilerPinGuard, '/alquiler')).toBe(true);
    TestBed.resetTestingModule();
    montar(false);
    const r = await correr(alquilerPinGuard, '/alquiler');
    expect(r instanceof UrlTree).toBe(true); // → /auth/pin (PIN puesto, sin desbloquear)
    expect(TestBed.inject(Router).serializeUrl(r as UrlTree)).toBe('/auth/pin');
  });

  it('menú: el externo ve SOLO la tarjeta Alquiler (sin agente, calendario, mensajes, Compa…)', () => {
    const tiles = visibleHomeTiles(ctxFalso({ esAlquilerExterno: () => true, hasModulo: (m: string) => m === 'alquiler' }));
    expect(tiles.map((t) => t.modulo)).toEqual(['alquiler']);
    expect(tiles[0].route).toBe('/alquiler');
  });

  it('menú: el personal con el módulo y el chofer asignado también ven la tarjeta; el resto no', () => {
    const con = (on: Record<string, unknown>) => visibleHomeTiles(ctxFalso(on)).map((t) => t.modulo);
    expect(con({ hasModulo: (m: string) => m === 'alquiler' })).toContain('alquiler');
    expect(con({ alquilerAsignado: () => true })).toContain('alquiler');
    expect(con({})).not.toContain('alquiler');
  });

  it('rutas: toda pantalla (salvo auth, /actualizar y /403) pasa por pinGuard o alquilerPinGuard', () => {
    // Si una pantalla nueva olvidara el pinGuard, el externo podría abrirla. Esta prueba lo impide.
    const libres = /^(auth\/|actualizar$|403$|instalar-chat$|\*\*$|$)/;
    const sinGuard: string[] = [];
    for (const r of routes) {
      if (!r.loadComponent && !r.loadChildren) continue; // redirecciones
      const p = r.path ?? '';
      if (libres.test(p)) continue;
      const guards = (r.canActivate ?? []) as unknown[];
      if (!guards.includes(pinGuard) && !guards.includes(alquilerPinGuard)) sinGuard.push(p);
    }
    expect(sinGuard).toEqual([]);
  });
});
