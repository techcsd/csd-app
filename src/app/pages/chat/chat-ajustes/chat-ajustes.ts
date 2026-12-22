import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { UserContextService } from '../../../core/services/user-context.service';
import { SessionService } from '../../../core/services/session.service';
import { PinService } from '../../../core/services/pin.service';
import { ToggleSwitch } from '../../../shared/ui/toggle-switch/toggle-switch';
import { Icon } from '../../../shared/ui/icon/icon';
import { PushService } from '../../../core/services/push.service';
import { MiAgenteService } from '../../../core/services/mi-agente.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { abrirUrlExterna } from '../../../core/utils/abrir-url.util';
import { CHAT_PUSH_CONFIGURADO } from '../../../../environments/canal.generated';
import { environment } from '../../../../environments/environment';

type AvisosEn = 'chat' | 'app' | 'ambas';

/** EK3 — pestaña «Ajustes» de CSD Chat: cuenta, dónde llegan los avisos de mensajes, abrir CSD App, salir. */
@Component({
  selector: 'app-chat-ajustes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, ToggleSwitch, Icon],
  templateUrl: './chat-ajustes.html',
  styleUrl: './chat-ajustes.scss',
})
export class ChatAjustes implements OnInit {
  private ctx = inject(UserContextService);
  private session = inject(SessionService);
  private push = inject(PushService);
  private agente = inject(MiAgenteService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private pin = inject(PinService);

  nombre = this.ctx.nombre;
  version = environment.version;
  esDev = environment.entorno === 'dev';
  avisosEn = signal<AvisosEn>('chat');
  cargado = signal(false);
  /** EM7 — «Pedir PIN al abrir»: apagado por defecto en CSD Chat. */
  pedirPin = signal(false);

  /** «Avisos no configurados» cuando este build no trae Firebase (APK) — paso de Tecnología. */
  get avisosNoConfigurados(): boolean {
    return Capacitor.isNativePlatform() && !CHAT_PUSH_CONFIGURADO;
  }

  get avisosActivos(): boolean {
    return this.push.disponible;
  }

  ngOnInit(): void {
    void this.pin.chatRequierePin().then((v) => this.pedirPin.set(v));
    void this.agente.panel().then((r) => {
      if (r.panel) this.avisosEn.set(r.panel.ajustes.avisos_mensajes_en);
      this.cargado.set(true);
    });
  }

  async cambiarAvisos(v: string): Promise<void> {
    const nuevo: AvisosEn = v === 'app' || v === 'ambas' ? v : 'chat';
    const previo = this.avisosEn();
    this.avisosEn.set(nuevo);
    const ok = await this.agente.guardarAjustes({ avisos_mensajes_en: nuevo });
    if (!ok) {
      this.avisosEn.set(previo);
      this.toast.error(this.i18n.t('No pude guardar el ajuste. Intenta con señal.'));
    }
  }

  /** EM7 — encender = crear el PIN (pantalla de PIN); apagar = borrarlo y dejar de pedirlo. */
  async cambiarPedirPin(on: boolean): Promise<void> {
    if (on) {
      await this.pin.chatActivarPin();
      await this.router.navigate(['/auth/pin-setup']);
      return;
    }
    await this.pin.chatDesactivarPin();
    this.pedirPin.set(false);
    this.toast.success(this.i18n.t('Listo: ya no se pide el PIN al abrir.'));
  }

  async abrirCsdApp(): Promise<void> {
    const id = this.esDev ? 'com.constructorasd.csdapp.dev' : 'com.constructorasd.csdapp';
    try {
      if (Capacitor.isNativePlatform() && (await AppLauncher.canOpenUrl({ url: id })).value) {
        await AppLauncher.openUrl({ url: id });
        return;
      }
    } catch {
      /* cae a la web */
    }
    await abrirUrlExterna(environment.appUrl);
  }

  irAgente(): void {
    void this.router.navigate(['/mi-agente']);
  }

  async salir(): Promise<void> {
    await this.session.logout();
    void this.router.navigate(['/auth/login']);
  }
}
