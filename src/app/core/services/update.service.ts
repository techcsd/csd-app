import { inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, NavigationError, Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { ToastService } from './toast.service';
import { NavGuardService } from './nav-guard.service';
import { SyncService } from '../sync/sync.service';
import { ErrorReportService } from './error-report.service';

import { I18nService } from '../i18n/i18n.service';
import { environment } from '../../../environments/environment';

/**
 * PWA update handling (Deployment doc §3 / AU10). Una PWA es una página web: cuando
 * el service worker trae un build nuevo lo activamos y recargamos SOLOS — nunca un
 * botón "Actualizar" (ese gate es solo de la APK nativa; ver version.service).
 *
 * AU10 — la recarga es SEGURA y sin bucle:
 *  (a) NUNCA se recarga en medio de un formulario/firma/wizard (`navGuard.formActivo`)
 *      ni con una subida del outbox en curso (`sync.syncing()`); la recarga se DIFIERE
 *      hasta que el usuario esté en una pantalla segura (al cerrar el form, al volver la
 *      PWA al frente, o por un watcher de respaldo).
 *  (b) NUNCA descarta datos: el outbox vive en IndexedDB y sobrevive a la recarga; Dexie
 *      corre sus upgrades preservando lo pendiente, así que una "actualización normal" es
 *      silenciosa y sin pérdida. (El único caso que ameritaría aviso sería un cambio de
 *      esquema destructivo, que Dexie maneja en su propia rutina de upgrade.)
 *  (c) Anti-bucle: sólo se aplica una recarga por pestaña dentro de una ventana corta.
 *
 * Inert en dev (SW deshabilitado) y en nativo (las updates de la APK son aparte).
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private i18n = inject(I18nService);
  private swUpdate = inject(SwUpdate);
  private toast = inject(ToastService);
  private navGuard = inject(NavGuardService);
  private sync = inject(SyncService);
  private router = inject(Router);
  private errorReport = inject(ErrorReportService);

  /** Hay un build nuevo activado esperando una recarga segura. */
  private pendingReload = false;
  /** Watcher de respaldo mientras la recarga está diferida. */
  private reloadTimer: ReturnType<typeof setInterval> | null = null;
  private static readonly RELOAD_GUARD_KEY = 'sw-reloaded-at';

  /**
   * EG12 — UNA sola autoridad de recarga. `index.html` (rescate de arranque) y este
   * servicio trabajaban sin hablarse: uno recargaba mientras el otro reparaba →
   * blanco → recarga sola → pantalla de rescate. Ahora ambos respetan:
   *  - REPARANDO_KEY (sessionStorage): epoch ms hasta el que alguien repara/recarga;
   *    si está vigente, el otro NO recarga.
   *  - LAST_REPAIR_KEY (localStorage): máximo UNA auto-reparación cada 10 min por
   *    dispositivo (sobrevive a recargas y a cerrar la PWA).
   *  - PASO_KEY (sessionStorage): 1 = recarga suave hecha · 2 = reparación dura hecha.
   * Mismos nombres en `src/index.html` (ES5): si cambias uno, cambia el otro.
   */
  static readonly REPARANDO_KEY = 'csd-reparando-hasta';
  static readonly LAST_REPAIR_KEY = 'csd-repair-at';
  static readonly PASO_KEY = 'csd-repair-paso';
  static readonly RELOAD_REASON_KEY = 'csd-reload-reason';
  static readonly REPARANDO_TTL_MS = 30_000;
  static readonly AUTO_REPAIR_COOLDOWN_MS = 10 * 60_000;
  /** Tras este tiempo sana, la sesión «perdona» el paso de reparación ya hecho. */
  private static readonly PASO_RESET_MS = 120_000;

  /** CO1 — cuántas instalaciones de versión fallaron esta sesión (sin recargar). */
  private installFailures = 0;

  /** CO1 — true cuando el SW quedó en un estado degradado (falló repetido o
   *  `unrecoverable`): Perfil/«Reparar la app» y `check()` lo usan para ofrecer
   *  reparar en vez de mentir "ya tienes la última versión". */
  necesitaReparar = signal(false);

  init(): void {
    // EG12 — la app ya pintó y lleva sana un rato: la próxima falla es un episodio nuevo.
    setTimeout(() => {
      try {
        sessionStorage.removeItem(UpdateService.PASO_KEY);
        sessionStorage.removeItem(UpdateService.REPARANDO_KEY);
      } catch {
        /* best-effort */
      }
    }, UpdateService.PASO_RESET_MS);
    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates.subscribe((evt) => {
        if (evt.type === 'VERSION_READY') {
          void this.applyUpdate();
        } else if (evt.type === 'VERSION_INSTALLATION_FAILED') {
          this.installFailures++;
          // DB14 — ¿la falla fue un fetch de red/404 (chunk perdido tras un deploy
          // nuevo, o el servidor sin responder)? ngsw-worker.js reporta ese caso con
          // "Response not Ok (fetchAndCacheOnce): ... returned response <status>" o,
          // si ni hubo respuesta, "Failed to fetch"/NetworkError — una señal concreta,
          // no inventada (ver node_modules/@angular/service-worker/ngsw-worker.js).
          const esFalloDeRed = this.esFalloDeRedOChunk(evt.error);
          void this.errorReport.report('sync', `sw_update: instalación falló (${this.installFailures}ª vez)`, {
            sw_event: 'VERSION_INSTALLATION_FAILED',
            error: evt.error,
            intento: this.installFailures,
            es_fallo_red: esFalloDeRed,
          });
          // CO1 — 2 fallas de instalación en la misma sesión → el SW está atascado;
          // auto-reparar en vez de dejar al usuario congelado para siempre.
          // DB14 — si ya sabemos que fue un fetch de red/404 de un chunk, no hace
          // falta esperar la 2ª: reparamos desde la 1ª (el chunk no va a aparecer solo).
          if (this.installFailures >= 2 || esFalloDeRed) void this.autoRepair('instalacion_fallida_repetida');
        }
      });

      this.swUpdate.unrecoverable.subscribe((evt) => {
        void this.errorReport.report('sync', `sw_update: unrecoverable — ${evt.reason}`, {
          sw_event: 'unrecoverable',
          reason: evt.reason,
        });
        void this.autoRepair('unrecoverable');
      });

      // AP8/AU10 — iOS/Safari PWA no chequea el SW de forma fiable (suspende la pestaña).
      // Chequeamos ACTIVAMENTE al arrancar y cada vez que la PWA vuelve al frente, para
      // que un cambio publicado se tome solo (antes se quedaban en un build viejo — el
      // que aún mostraba el prompt de actualizar y reportaba versión vieja en AS3).
      void this.pull();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        // Si había una recarga diferida, intentarla ahora que volvió el usuario; si no,
        // buscar una versión nueva.
        if (this.pendingReload) this.tryReload();
        else void this.pull();
      });

      // Al terminar cada navegación (p. ej. el chofer cerró el wizard) reintentamos la
      // recarga diferida: ya no hay formulario activo → es un buen momento seguro.
      this.router.events.subscribe((e) => {
        if (e instanceof NavigationEnd && this.pendingReload) this.tryReload();
        // DT5 — el bundle abierto pide un chunk que el deploy nuevo ya borró: el servidor
        // responde 404 (text/html) y el navegador reporta "'text/html' is not a valid
        // JavaScript MIME type" / "Failed to fetch dynamically imported module". Reparar
        // (SW + cachés, nunca IndexedDB) y recargar en vez de dejar la pantalla muerta.
        if (e instanceof NavigationError) {
          const msg = String((e.error as { message?: string } | null)?.message ?? e.error ?? '');
          if (/dynamically imported module|not a valid JavaScript MIME type|Loading chunk/i.test(msg)) {
            void this.autoRepair('chunk_perdido');
          }
        }
      });
    }

    // DV3 — ya no hay aviso propio en la app nativa: el aviso de "versión nueva" lo da
    // app.ts (RPC version_publicada) con toast + banner + pantalla /actualizar. El
    // aviso viejo (version.json → «Descárgala desde "CSD App" en el sistema») salía
    // DUPLICADO y con un texto obsoleto (también en los canales Play/App Store).
  }

  /** Best-effort: pide al SW que busque una versión nueva (silencioso si no hay). */
  private async pull(): Promise<void> {
    try {
      await this.swUpdate.checkForUpdate();
    } catch {
      /* offline / SW no listo — ignore */
    }
  }

  /** VERSION_READY: activar el build nuevo y programar una recarga segura. */
  private async applyUpdate(): Promise<void> {
    try {
      await this.swUpdate.activateUpdate();
    } catch {
      /* ya activo o SW no listo — la recarga igual traerá el build nuevo */
    }
    this.pendingReload = true;
    this.tryReload();
    // Respaldo: si ahora es inseguro (form/subida), reintentar hasta que se pueda.
    if (this.pendingReload && !this.reloadTimer) {
      this.reloadTimer = setInterval(() => this.tryReload(), 3000);
    }
  }

  /** Recarga si es seguro; si no, se queda diferida (la reintentan los watchers). */
  private tryReload(): void {
    if (!this.pendingReload) return;
    // (a) No interrumpir un formulario/firma/wizard ni una subida del outbox en curso.
    if (this.navGuard.formActivo || this.sync.syncing()) return;
    // EG12 — si el rescate de arranque (index.html) o una reparación ya recarga, no competir.
    if (this.reparandoActivo()) return;

    // (c) Anti-bucle: no repetir una recarga si ya hicimos una hace muy poco.
    const last = Number(sessionStorage.getItem(UpdateService.RELOAD_GUARD_KEY) || 0);
    if (last && Date.now() - last < 10_000) {
      this.finishReloadWatcher();
      return;
    }

    this.pendingReload = false;
    this.finishReloadWatcher();
    sessionStorage.setItem(UpdateService.RELOAD_GUARD_KEY, String(Date.now()));
    this.marcarReparando();
    UpdateService.marcarRecarga('version_nueva');
    this.toast.show(this.i18n.t('Actualizando a la última versión…'), 'info', 1500);
    setTimeout(() => document.location.reload(), 800);
  }

  private finishReloadWatcher(): void {
    if (this.reloadTimer) {
      clearInterval(this.reloadTimer);
      this.reloadTimer = null;
    }
  }

  /**
   * CO1 — auto-reparación: el service worker quedó en un estado del que nunca
   * sale solo (instalación fallida repetida / `unrecoverable`). Se desregistra el
   * SW y se borran las cachés de `caches` (los assets: se vuelven a bajar solos),
   * **nunca IndexedDB** (ahí vive el outbox — Dexie no se toca). Respeta el mismo
   * candado anti-formulario que una recarga normal, y un candado propio más largo
   * para no repetir la reparación en bucle si el SW sigue roto.
   */
  async autoRepair(motivo: string): Promise<void> {
    // EG12 — otra autoridad (index.html u otra llamada) ya está recargando: no pelear.
    if (this.reparandoActivo()) return;
    const dosPasos = motivo === 'chunk_perdido';
    const paso = Number(sessionStorage.getItem(UpdateService.PASO_KEY) || 0);
    if (paso >= 2) return; // ya se hizo todo en esta sesión: queda el rescate manual
    if (paso === 0) {
      // Máximo UNA auto-reparación por dispositivo cada 10 min (episodio = paso 1 + paso 2).
      if (!this.puedeAutoReparar()) return;
      try {
        localStorage.setItem(UpdateService.LAST_REPAIR_KEY, String(Date.now()));
      } catch {
        /* best-effort */
      }
    }
    // chunk_perdido en DOS pasos: 1º activar + recarga normal (sin borrar cachés; casi
    // siempre basta: el SW trae el build nuevo con sus chunks); solo si vuelve a fallar
    // en la misma sesión se desregistra el SW y se borran las cachés (lo de siempre).
    const duro = !dosPasos || paso >= 1;
    try {
      sessionStorage.setItem(UpdateService.PASO_KEY, String(duro ? 2 : 1));
    } catch {
      /* best-effort */
    }
    void this.errorReport.report('sync', `sw_update: auto-reparando (${motivo})`, {
      sw_motivo: motivo,
      sw_paso: duro ? 'duro' : 'suave',
      sw_de: environment.version,
    });

    // No interrumpir un formulario/firma en curso: se reintenta cuando sea seguro,
    // igual que una recarga normal diferida.
    if (this.navGuard.formActivo || this.sync.syncing()) {
      this.pendingReload = true;
      if (!this.reloadTimer) this.reloadTimer = setInterval(() => this.tryReload(), 3000);
      return;
    }
    if (duro) {
      this.necesitaReparar.set(true);
      UpdateService.marcarRecarga(motivo === 'chunk_perdido' ? 'chunk_perdido_duro' : motivo);
      await this.reparar();
    } else {
      UpdateService.marcarRecarga('chunk_perdido');
      await this.recargaSuave();
    }
  }

  /** EG12 — paso 1 de chunk_perdido: activar la versión nueva y recargar, SIN borrar nada. */
  private async recargaSuave(): Promise<void> {
    this.marcarReparando();
    if (this.swUpdate.isEnabled) {
      try {
        await Promise.race([
          this.swUpdate.checkForUpdate().then(() => this.swUpdate.activateUpdate()),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      } catch {
        /* SW no listo: la recarga igual lo intenta */
      }
    }
    this.toast.show(this.i18n.t('Actualizando la app…'), 'info', 1500);
    setTimeout(() => document.location.reload(), 800);
  }

  /** EG12 — ¿hay una reparación/recarga en curso (propia o del rescate de index.html)? */
  reparandoActivo(): boolean {
    try {
      return Number(sessionStorage.getItem(UpdateService.REPARANDO_KEY) || 0) > Date.now();
    } catch {
      return false;
    }
  }

  private marcarReparando(): void {
    try {
      sessionStorage.setItem(UpdateService.REPARANDO_KEY, String(Date.now() + UpdateService.REPARANDO_TTL_MS));
    } catch {
      /* best-effort */
    }
  }

  /** EG12 — ¿pasaron ≥10 min desde la última auto-reparación de este dispositivo? */
  puedeAutoReparar(): boolean {
    try {
      const last = Number(localStorage.getItem(UpdateService.LAST_REPAIR_KEY) || 0);
      return !last || Date.now() - last >= UpdateService.AUTO_REPAIR_COOLDOWN_MS;
    } catch {
      return true;
    }
  }

  /**
   * EG12 — telemetría de arranque: anota POR QUÉ se va a recargar (y desde qué versión).
   * El próximo arranque sano lo reporta (app.config; firmas estables «arranque: recarga
   * por <motivo>»). Mismo formato que escribe index.html.
   */
  static marcarRecarga(motivo: string): void {
    try {
      localStorage.setItem(
        UpdateService.RELOAD_REASON_KEY,
        JSON.stringify({ motivo, de: environment.version, t: Date.now() }),
      );
    } catch {
      /* best-effort */
    }
  }

  /**
   * CO1 — "Reparar la app" (Perfil › Acerca de, y `/actualizar` en PWA). Misma
   * rutina que la auto-reparación, pero invocable a mano y sin esperar el candado
   * de 60s (el usuario decidió tocarla). Nunca borra el outbox (IndexedDB/Dexie).
   */
  async reparar(): Promise<void> {
    this.marcarReparando();
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.();
      if (regs) await Promise.all(regs.map((r) => r.unregister()));
    } catch {
      /* best-effort */
    }
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      /* best-effort */
    }
    this.necesitaReparar.set(false);
    this.toast.show(this.i18n.t('Reparando la app…'), 'info', 1500);
    setTimeout(() => document.location.reload(), 800);
  }

  /**
   * DB14 — true si el mensaje de error de una `VERSION_INSTALLATION_FAILED` apunta a
   * un fetch de red/404 (status HTTP incluido en el texto, o "Failed to fetch"/
   * NetworkError cuando no hubo respuesta siquiera). No es una heurística inventada:
   * son los strings exactos que arma `ngsw-worker.js` al fallar `fetchAndCacheOnce`.
   */
  private esFalloDeRedOChunk(error: string | undefined): boolean {
    if (!error) return false;
    return /response not ok|failed to fetch|networkerror|err_internet_disconnected|err_network|err_failed/i.test(error);
  }

  /** Manual "Buscar actualización" from Perfil / pantalla /actualizar en PWA. */
  async check(): Promise<void> {
    if (!this.swUpdate.isEnabled) {
      this.toast.success(this.i18n.t('Ya tienes la última versión.'));
      return;
    }
    // CO1 — si el SW ya quedó marcado como degradado, no hay nada que "buscar":
    // decirlo tal cual y dejar que el usuario repare.
    if (this.necesitaReparar()) {
      this.toast.error(this.i18n.t('La app no pudo actualizarse sola. Toca "Reparar la app".'));
      return;
    }
    const found = await this.swUpdate.checkForUpdate();
    if (!found) this.toast.success(this.i18n.t('Ya tienes la última versión.'));
    // If found, the VERSION_READY handler above takes over (activa + recarga seguro).
  }
}
