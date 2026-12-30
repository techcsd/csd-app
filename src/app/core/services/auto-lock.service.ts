import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { SessionService } from './session.service';
import { PinService } from './pin.service';
import { UserContextService } from './user-context.service';
import { ToastService } from './toast.service';
import { AutosaveService } from './autosave.service';
import { DeepLinkService } from './deep-link.service';

import { I18nService } from '../i18n/i18n.service';
// Re-lock after this long in the background. Short enough to protect a phone
// left on a table; long enough that taking a photo (which backgrounds the
// WebView briefly) doesn't kick the user back to the PIN mid-capture.
const LOCK_AFTER_MS = 45_000;

/**
 * Requires the PIN again when the app is reopened after being in the
 * background (User Flow §2: "Reapertura de la app pide PIN"). The in-memory
 * unlock alone only covered a full cold start; this covers resume too.
 */
@Injectable({ providedIn: 'root' })
export class AutoLockService {
  private i18n = inject(I18nService);
  private session = inject(SessionService);
  private pin = inject(PinService);
  private ctx = inject(UserContextService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private autosave = inject(AutosaveService);
  private deepLink = inject(DeepLinkService);
  private hiddenAt: number | null = null;

  init(): void {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible') {
        void this.maybeLock();
      }
    });
  }

  private async maybeLock(): Promise<void> {
    const away = this.hiddenAt ? Date.now() - this.hiddenAt : 0;
    this.hiddenAt = null;
    if (!this.session.unlocked()) return;

    // APP-047: un background breve (ej. tomar una foto backgroundea el WebView
    // unos segundos) no debe bloquear NI disparar un round-trip de red en cada
    // resume. Solo en resumes "reales" (≥ LOCK_AFTER_MS) revalidamos y bloqueamos.
    if (away < LOCK_AFTER_MS) return;

    // A user deactivated in SGC while away is logged out on return (PERM-02).
    if ((await this.ctx.checkActivo()) === false) {
      await this.session.logout();
      this.toast.error(this.i18n.t('Tu usuario fue desactivado. Habla con administración.'));
      await this.router.navigate(['/auth/login']);
      return;
    }

    if (!(await this.pin.isSet())) return;
    // QA-16 (AJ15) — asegurar que cualquier formulario en curso quede persistido
    // antes de bloquear (el bloqueo destruye la pantalla sin diálogo de descarte).
    // AutosaveService ya hace flush en `visibilitychange→hidden`; esto es un
    // cinturón-y-tirantes por si el freeze del WebView cortó aquel flush.
    await this.autosave.flushAll();
    this.deepLink.guardar(this.router.url); // EO5 — tras el PIN se vuelve a donde estaba
    this.session.lock();
    await this.router.navigate(['/auth/pin']);
  }
}
