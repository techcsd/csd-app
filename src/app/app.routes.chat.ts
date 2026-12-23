import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { pinGuard } from './core/guards/pin.guard';
import { pinOpcionalGuard } from './core/guards/pin-opcional.guard';
import { routes } from './app.routes';

/**
 * EK3 — rutas de CSD Chat (PWA aparte y APK `com.constructorasd.csdchat`): SOLO mensajería.
 * Reusa las pantallas de `pages/mensajes` y las de auth. Las URLs `/mensajes/:id` se conservan
 * (el hilo y los avisos push navegan a ellas); cualquier otra ruta de CSD App cae a Chats.
 * EM7 — el PIN es OPCIONAL en CSD Chat (`pinOpcionalGuard`): apagado por defecto; CSD App sigue con `pinGuard`.
 */
export const routesChat: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'chats' },
  { path: 'instalar', loadComponent: () => import('./pages/chat/chat-instalar/chat-instalar').then((m) => m.ChatInstalar) },
  { path: 'auth/login', loadComponent: () => import('./pages/auth/login/login').then((m) => m.LoginPage) },
  { path: 'auth/reset', loadComponent: () => import('./pages/auth/reset/reset').then((m) => m.ResetPage) },
  { path: 'auth/set-password', loadComponent: () => import('./pages/auth/set-password/set-password').then((m) => m.SetPasswordPage) },
  { path: 'auth/pin-setup', canActivate: [authGuard], loadComponent: () => import('./pages/auth/pin-setup/pin-setup').then((m) => m.PinSetupPage) },
  { path: 'auth/pin', canActivate: [authGuard], loadComponent: () => import('./pages/auth/pin-unlock/pin-unlock').then((m) => m.PinUnlockPage) },
  { path: 'auth/pin-change', canActivate: [authGuard, pinGuard], loadComponent: () => import('./pages/auth/pin-change/pin-change').then((m) => m.PinChangePage) },
  {
    // Shell con barra de pestañas: Chats · Grupos · Personas · Ajustes.
    path: '',
    canActivate: [authGuard, pinOpcionalGuard],
    loadComponent: () => import('./pages/chat/chat-shell/chat-shell').then((m) => m.ChatShell),
    children: [
      { path: 'chats', loadComponent: () => import('./pages/mensajes/mensajes').then((m) => m.MensajesPage) },
      { path: 'grupos', data: { filtro: 'grupo' }, loadComponent: () => import('./pages/mensajes/mensajes').then((m) => m.MensajesPage) },
      { path: 'personas', loadComponent: () => import('./pages/chat/chat-personas/chat-personas').then((m) => m.ChatPersonas) },
      { path: 'ajustes', loadComponent: () => import('./pages/chat/chat-ajustes/chat-ajustes').then((m) => m.ChatAjustes) },
    ],
  },
  // Pantallas completas (fuera de la barra de pestañas).
  { path: 'mensajes/nuevo-grupo', canActivate: [authGuard, pinOpcionalGuard], loadComponent: () => import('./pages/mensajes/nuevo-grupo/nuevo-grupo').then((m) => m.NuevoGrupoPage) },
  { path: 'mensajes/:id/info', canActivate: [authGuard, pinOpcionalGuard], loadComponent: () => import('./pages/mensajes/grupo-info/grupo-info').then((m) => m.GrupoInfoPage) },
  { path: 'mensajes/:id', canActivate: [authGuard, pinOpcionalGuard], loadComponent: () => import('./pages/mensajes/thread/thread').then((m) => m.MensajesThreadPage) },
  { path: 'mensajes', redirectTo: 'chats', pathMatch: 'full' },
  // Mi agente también vive en CSD Chat (conversación fija + pantalla completa).
  { path: 'mi-agente', canActivate: [authGuard, pinOpcionalGuard], loadComponent: () => import('./pages/mi-agente/mi-agente').then((m) => m.MiAgentePage) },
  // 2.87.7 — actualización in-app: el banner «Nueva versión disponible» y la push de versión navegan a /actualizar.
  // Sin esta ruta el comodín `**` los mandaba a Chats y CSD Chat no se podía actualizar desde la app (desde 2.84.0).
  { path: 'actualizar', canActivate: [authGuard], loadComponent: () => import('./pages/actualizar/actualizar').then((m) => m.ActualizarPage) },
  { path: 'home', redirectTo: 'chats', pathMatch: 'full' },
  { path: '**', redirectTo: 'chats' },
];

/** Se llama desde main.ts ANTES de bootstrap: `provideRouter` ya guarda la referencia al arreglo. */
export function aplicarRutasChat(): void {
  routes.splice(0, routes.length, ...routesChat);
}
