// EK3 — «producto»: el mismo bundle web sirve a dos apps. `csd` = CSD App completa;
// `chat` = CSD Chat (solo mensajería). Se resuelve UNA vez, antes de arrancar Angular
// (main.ts → resolverProducto), para que las rutas y el shell ya nazcan correctos sin
// parpadeo. Orden de decisión:
//   1) Nativo Android/iOS: `App.getInfo().id` (applicationId del flavor) — com.constructorasd.csdchat[.dev].
//   2) Marca inyectada en index.html por el build de la PWA de chat (`window.__CSD_PRODUCTO`).
//   3) Dominio: chat.* / chat-dev.* (respaldo).
import { Capacitor } from '@capacitor/core';

export type Producto = 'csd' | 'chat';

/** Valor de `producto` que viaja al servidor al registrar el aviso push (EK3c). */
export type ProductoPush = 'csd_app' | 'csd_chat' | 'sgc_web';

let actual: Producto = 'csd';

/** ¿Este applicationId pertenece a CSD Chat? (puro, testeable). */
export function esIdDeChat(appId: string | null | undefined): boolean {
  return !!appId && /(^|\.)csdchat(\.|$)/.test(appId);
}

/** Decide el producto a partir de las tres señales (puro, testeable). */
export function decidirProducto(senales: { appId?: string | null; marca?: string | null; host?: string | null }): Producto {
  if (esIdDeChat(senales.appId)) return 'chat';
  if (senales.marca === 'chat') return 'chat';
  if (senales.host && /^chat(-dev)?\./.test(senales.host)) return 'chat';
  return 'csd';
}

/** Se llama una vez antes de `bootstrapApplication`. Nunca lanza (ante la duda: CSD App). */
export async function resolverProducto(): Promise<Producto> {
  let appId: string | null = null;
  if (Capacitor.isNativePlatform()) {
    try {
      const { App } = await import('@capacitor/app');
      appId = (await App.getInfo()).id;
    } catch {
      appId = null;
    }
  }
  const w = globalThis as unknown as { __CSD_PRODUCTO?: string; location?: { hostname?: string } };
  actual = decidirProducto({ appId, marca: w.__CSD_PRODUCTO ?? null, host: w.location?.hostname ?? null });
  try {
    document.documentElement.setAttribute('data-producto', actual);
  } catch {
    /* best-effort */
  }
  return actual;
}

export function producto(): Producto {
  return actual;
}

export function esChat(): boolean {
  return actual === 'chat';
}

/** Producto de PUSH de esta instalación (CSD Chat vs CSD App; la web del SGC no usa este bundle). */
export function productoPush(): ProductoPush {
  return actual === 'chat' ? 'csd_chat' : 'csd_app';
}

/** Dominio de la PWA de CSD Chat según el entorno (prod: chat.<dominio>, dev: chat-dev.<dominio>). */
export function urlChat(entorno: 'dev' | 'prod'): string {
  return entorno === 'dev' ? 'https://chat-dev.sgcconstructorasd.com' : 'https://chat.sgcconstructorasd.com';
}

/** applicationId de CSD Chat por entorno (para abrirla desde CSD App). */
export function idAndroidChat(entorno: 'dev' | 'prod'): string {
  return entorno === 'dev' ? 'com.constructorasd.csdchat.dev' : 'com.constructorasd.csdchat';
}
