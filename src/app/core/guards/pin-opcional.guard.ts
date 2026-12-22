import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from '../services/session.service';
import { DeepLinkService } from '../services/deep-link.service';
import { PinService } from '../services/pin.service';

/**
 * EM7 — guard de CSD Chat: el PIN es OPCIONAL y viene apagado por defecto.
 * Solo se pide si la persona lo activó (Ajustes › Seguridad › «Pedir PIN al abrir») o ya tenía
 * un PIN y no lo apagó. Sin PIN → entra directo. CSD App sigue con `pinGuard` (obligatorio).
 */
export const pinOpcionalGuard: CanActivateFn = async (_route, state) => {
  const session = inject(SessionService);
  const pin = inject(PinService);
  const router = inject(Router);
  const deepLink = inject(DeepLinkService);

  if (session.unlocked()) return true;

  if (!(await pin.chatRequierePin())) {
    session.markUnlocked();
    return true;
  }
  deepLink.guardar(state.url);
  return router.createUrlTree(['/auth/pin']);
};
