import { inject, Injectable, signal } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';

/**
 * EG4 — indicador de navegación. Mientras baja el código de un módulo (ruta lazy) la pantalla anterior se
 * quedaba quieta sin aviso y se sentía «colgada». Si una navegación tarda más de `UMBRAL_MS` se muestra una
 * barra fina arriba (`<div class="nav-progress">` en app.html); las rápidas no parpadean.
 */
@Injectable({ providedIn: 'root' })
export class NavProgressService {
  private router = inject(Router);

  /** Una navegación lleva más de 150 ms. */
  private _activa = signal(false);
  activa = this._activa.asReadonly();

  private static readonly UMBRAL_MS = 150;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.empezar();
      else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) this.terminar();
    });
  }

  private empezar(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this._activa.set(true), NavProgressService.UMBRAL_MS);
  }

  private terminar(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this._activa.set(false);
  }
}
