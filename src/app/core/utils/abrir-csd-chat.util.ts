import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { environment } from '../../../environments/environment';
import { idAndroidChat, urlChat } from '../producto';
import { abrirUrlExterna } from './abrir-url.util';

/**
 * EK3d — abre CSD Chat. Android con la app instalada → la abre; Android sin ella, iPhone (PWA) y PC →
 * la página pública `/instalar` del dominio de chat (APK / «Compartir › Agregar a inicio» / «Instalar»).
 * Reutilizado por Inicio, Perfil y Mensajes para que el acceso sea siempre visible.
 */
export async function abrirCsdChat(): Promise<void> {
  const id = idAndroidChat(environment.entorno);
  try {
    if (Capacitor.isNativePlatform() && (await AppLauncher.canOpenUrl({ url: id })).value) {
      await AppLauncher.openUrl({ url: id });
      return;
    }
  } catch {
    /* cae a la página de instalación */
  }
  await abrirUrlExterna(`${urlChat(environment.entorno)}/instalar`);
}
