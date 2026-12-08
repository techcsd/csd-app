import { TestBed } from '@angular/core/testing';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NavProgressService } from './nav-progress.service';

describe('NavProgressService (EG4)', () => {
  const events = new Subject<unknown>();
  let svc: NavProgressService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { events } }] });
    svc = TestBed.inject(NavProgressService);
  });
  afterEach(() => vi.useRealTimers());

  it('una navegación rápida (<150 ms) no muestra la barra', () => {
    events.next(new NavigationStart(1, '/x'));
    vi.advanceTimersByTime(100);
    events.next(new NavigationEnd(1, '/x', '/x'));
    vi.advanceTimersByTime(500);
    expect(svc.activa()).toBe(false);
  });

  it('una navegación lenta (>150 ms) muestra la barra y la quita al terminar', () => {
    events.next(new NavigationStart(2, '/y'));
    vi.advanceTimersByTime(200);
    expect(svc.activa()).toBe(true);
    events.next(new NavigationEnd(2, '/y', '/y'));
    expect(svc.activa()).toBe(false);
  });
});
