import { ApplicationRef, EnvironmentInjector, Injectable, createComponent, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { SaludoAnimado } from './saludo-animado';
import { TAMANO_INTERNO, llevaAnimacion, varianteParaRuta } from '../../../core/motion/cabecera-animada';
import { CabeceraAnimadaService } from '../../../core/services/cabecera-animada.service';

/** Títulos de pantalla de la app (el primero que aparezca recibe la animación). */
const SELECTOR_TITULO = 'h1.screen__title, h1.inv-sub-header__title, h1.adm-sub__title, h1.hub-header__title';
// Pantallas con título propio (<modulo>__title, p. ej. .porconf__title): cae aquí si no hay ninguno de los de arriba.
// Se excluyen los h1 que NO son el título de una pantalla (PIN, login, compuerta de versión, éxito, checklist, novedades, bienvenida).
const SELECTOR_TITULO_PROPIO =
  'h1[class*="__title"]:not(.pin-screen__title):not(.login__title):not(.version-gate__title):not(.mov__ok-title):not(.checklist__bloqueo-title):not(.actu__title)';
const FUERA_DE_PANTALLA = '[role="dialog"], [aria-modal="true"], dialog';

/**
 * EC5 — inserta la animación de la variante del módulo junto al primer título de cada pantalla, sin editar las
 * ~200 plantillas (misma idea que la web). Un solo movimiento por pantalla; Inicio trae la suya (grúa 48 px).
 * Arranca desde `app.ts` y reintenta unos frames porque el título aparece tras cargar la ruta lazy.
 */
@Injectable({ providedIn: 'root' })
export class CabeceraInyector {
  private router = inject(Router);
  private appRef = inject(ApplicationRef);
  private injector = inject(EnvironmentInjector);
  private estado = inject(CabeceraAnimadaService);
  private iniciado = false;

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    void this.estado.sincronizar();
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.buscarTitulo(e.urlAfterRedirects, 0));
  }

  private buscarTitulo(url: string, intento: number): void {
    if (!llevaAnimacion(url)) return;
    const h1 =
      document.querySelector<HTMLElement>(SELECTOR_TITULO) ??
      Array.from(document.querySelectorAll<HTMLElement>(SELECTOR_TITULO_PROPIO)).find((el) => !el.closest(FUERA_DE_PANTALLA)) ??
      null;
    if (!h1) {
      if (intento < 20) setTimeout(() => this.buscarTitulo(url, intento + 1), 100);
      return;
    }
    if (h1.querySelector(':scope > app-saludo-animado')) return;
    const host = document.createElement('app-saludo-animado');
    host.style.marginRight = '8px';
    h1.insertBefore(host, h1.firstChild);
    const ref = createComponent(SaludoAnimado, { environmentInjector: this.injector, hostElement: host });
    ref.setInput('variante', varianteParaRuta(url));
    ref.setInput('tamano', TAMANO_INTERNO);
    this.appRef.attachView(ref.hostView);
    // Al cambiar de pantalla el h1 se destruye con la vista; limpiamos la vista del appRef.
    const limpiar = this.router.events.pipe(filter((ev) => ev instanceof NavigationEnd)).subscribe(() => {
      limpiar.unsubscribe();
      if (!document.body.contains(host)) ref.destroy();
    });
  }
}
