import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { resolverProducto } from './app/core/producto';
import { aplicarRutasChat } from './app/app.routes.chat';

// DU2 — si el arranque revienta, no dejar el teléfono en blanco: el guard inline de
// index.html pinta "No pudimos abrir la app" (Reintentar / Reparar).
// EK3 — el mismo bundle sirve a CSD App y a CSD Chat: se decide el «producto» ANTES de
// arrancar (applicationId nativo / marca de la PWA de chat / dominio) y, si es chat, se
// reemplazan las rutas por las de solo-chat (sin parpadeo del shell completo).
resolverProducto()
  .then((p) => {
    if (p === 'chat') aplicarRutasChat();
    return bootstrapApplication(App, appConfig);
  })
  .catch((err) => {
    console.error(err);
    const fail = (window as unknown as { __csdBootFail?: (m: string) => void }).__csdBootFail;
    fail?.(String((err && (err as Error).message) || err));
  });
