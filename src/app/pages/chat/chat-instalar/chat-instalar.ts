import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Icon } from '../../../shared/ui/icon/icon';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { environment } from '../../../../environments/environment';

type Plataforma = 'android' | 'iphone' | 'pc';

/**
 * EK3d — página pública «Instalar CSD Chat» (sin sesión): Android (APK), iPhone («Compartir ›
 * Agregar a inicio») y PC (Chrome/Edge «Instalar»). La pestaña inicial se elige según el dispositivo.
 */
@Component({
  selector: 'app-chat-instalar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, TranslatePipe],
  templateUrl: './chat-instalar.html',
  styleUrl: './chat-instalar.scss',
})
export class ChatInstalar {
  readonly apkUrl = `${environment.supabaseUrl}/storage/v1/object/public/app-releases/csd-chat-latest.apk`;
  readonly plataforma: Plataforma = (() => {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1)) return 'iphone';
    return 'pc';
  })();
}
