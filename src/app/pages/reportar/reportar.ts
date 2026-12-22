import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { OptionButton } from '../../shared/ui/option-button/option-button';
import { VoiceRecorder } from '../../shared/ui/voice-recorder/voice-recorder';
import { BigConfirm } from '../../shared/ui/big-confirm/big-confirm';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog/confirm-dialog';
import { ReportesService, ReporteTipo } from '../../core/services/reportes.service';
import { CameraService, CapturedPhoto } from '../../core/services/camera.service';
import { NetworkService } from '../../core/services/network.service';
import { ToastService } from '../../core/services/toast.service';
import { ConsentService } from '../../core/services/consent.service';
import { ReporteVozService } from '../../core/services/reporte-voz.service';
import {
  ASUNTO_VOZ_VACIO,
  descripcionDesdeVoz,
  llenarSinPisar,
  MAX_VOZ_SEG,
  VozEstado,
} from '../../core/util/reporte-voz.util';
import { GuardedWizard } from '../../shared/guarded-wizard';
import { MOTION_DIRECTIVES } from '../../shared/motion';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
/**
 * Reportar problema/mejora: any authenticated pilot user (driver/engineer) sends
 * feedback from the phone. Works offline via the outbox — queued and sent by
 * itself when signal returns. Dead-simple, glove-friendly single-screen form.
 */
@Component({
  selector: 'app-reportar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, OptionButton, VoiceRecorder, BigConfirm, ConfirmDialog, ...MOTION_DIRECTIVES, TranslatePipe],
  templateUrl: './reportar.html',
  styleUrl: './reportar.scss',
})
export class ReportarPage extends GuardedWizard {
  private i18n = inject(I18nService);
  private reportes = inject(ReportesService);
  private camera = inject(CameraService);
  private network = inject(NetworkService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private consent = inject(ConsentService);
  private vozSvc = inject(ReporteVozService);

  constructor() {
    super();
    this.registerBackGuard();
  }

  readonly tipos = [
    { value: 'error' as ReporteTipo, label: 'Un problema / error', icon: '🐞' },
    { value: 'mejora' as ReporteTipo, label: 'Una mejora / sugerencia', icon: '💡' },
    { value: 'duda' as ReporteTipo, label: 'Una duda', icon: '❓' },
  ];

  tipo = signal<ReporteTipo>('error');
  asunto = signal('');
  descripcion = signal('');
  fotos = signal<CapturedPhoto[]>([]);
  capturing = signal(false);
  submitting = signal(false);
  done = signal(false);

  // EL2 — nota de voz
  readonly maxVoz = MAX_VOZ_SEG;
  vozBlob = signal<Blob | null>(null);
  vozDur = signal(0);
  vozEstado = signal<VozEstado | null>(null);
  vozProcesando = signal(false);
  vozAviso = signal('');
  vozResumen = signal<string[]>([]);
  /** EM5 — true si la IA falló los 3 intentos: queda la transcripción sin resumen. */
  vozResumenPendiente = signal(false);
  vozTranscripcion = signal<string | null>(null);
  /** Para ignorar el resultado de una nota que la persona ya repitió o borró mientras se procesaba. */
  private vozTurno = 0;

  async addFoto(): Promise<void> {
    if (this.capturing()) return;
    this.capturing.set(true);
    try {
      const photo = await this.camera.takePhoto();
      if (photo) this.fotos.update((f) => [...f, photo]);
    } finally {
      this.capturing.set(false);
    }
  }

  removeFoto(i: number): void {
    const f = this.fotos()[i];
    if (f) URL.revokeObjectURL(f.previewUrl);
    this.fotos.update((list) => list.filter((_, idx) => idx !== i));
  }

  /** EL2 — la persona terminó (o borró) la nota de voz. Con señal + consentimiento de IA se convierte en campos del reporte. */
  async onVoz(blob: Blob | null): Promise<void> {
    const turno = ++this.vozTurno;
    this.vozResumenPendiente.set(false);
    this.vozResumen.set([]);
    this.vozTranscripcion.set(null);
    this.vozAviso.set('');
    this.vozProcesando.set(false);
    if (!blob) {
      this.vozBlob.set(null);
      this.vozEstado.set(null);
      this.vozDur.set(0);
      return;
    }
    this.vozBlob.set(blob);
    // EL2g — sin consentimiento de IA se graba y se envía igual, sin transcribir.
    if (this.consent.ia() !== true) {
      this.vozEstado.set('sin_consentimiento');
      this.vozAviso.set(this.i18n.t('Enviaremos tu nota tal cual y la escuchamos nosotros.'));
      return;
    }
    // EL2e — sin señal: el reporte sale con el audio y el servidor lo llena cuando llegue.
    if (!this.network.online()) {
      this.vozEstado.set('pendiente');
      this.vozAviso.set(this.i18n.t('Sin señal. Tu reporte se llenará solo cuando llegue.'));
      return;
    }
    this.vozProcesando.set(true);
    const r = await this.vozSvc.procesar(blob);
    if (turno !== this.vozTurno) return; // repitió o borró la nota mientras se procesaba
    this.vozProcesando.set(false);
    if (!r.ok) {
      // El servidor manda en el consentimiento de IA: sin él el audio se envía igual, solo que sin transcribir (EL2g).
      this.vozEstado.set(r.causa === 'vacio' ? 'fallo' : r.causa === 'sin_consentimiento' ? 'sin_consentimiento' : 'pendiente');
      this.vozAviso.set(this.i18n.t(r.mensaje));
      return;
    }
    this.vozTranscripcion.set(r.transcripcion);
    this.vozEstado.set('listo');
    if (r.resultado) {
      const nuevo = { asunto: r.resultado.asunto, descripcion: descripcionDesdeVoz(r.resultado) };
      // EL2c — la persona revisa y corrige antes de enviar; no se pisa lo que ya escribió.
      if (!this.asunto().trim() && !this.descripcion().trim()) this.tipo.set(r.resultado.tipo);
      const lleno = llenarSinPisar({ asunto: this.asunto(), descripcion: this.descripcion() }, nuevo);
      this.asunto.set(lleno.asunto);
      this.descripcion.set(lleno.descripcion);
      this.vozResumen.set(r.resultado.resumen);
    } else {
      // Falló la IA pero la transcripción sirve: va a «Cuéntanos» con asunto «Reporte por voz» (EL2c).
      const lleno = llenarSinPisar(
        { asunto: this.asunto(), descripcion: this.descripcion() },
        { asunto: ASUNTO_VOZ_VACIO, descripcion: r.transcripcion },
      );
      this.asunto.set(lleno.asunto);
      this.descripcion.set(lleno.descripcion);
      // EM5 — 3 intentos y la IA no alcanzó a resumir: se dice «Resumen pendiente» (el servidor lo reintenta al llegar).
      this.vozResumenPendiente.set(true);
    }
    this.vozAviso.set(this.i18n.t('Revisa lo que entendimos y corrígelo si hace falta.'));
  }

  async submit(): Promise<void> {
    if (this.submitting()) return;
    if (this.vozProcesando()) {
      this.toast.error(this.i18n.t('Espera un momento, estamos entendiendo tu nota.'));
      return;
    }
    const voz = this.vozBlob();
    const asunto = this.asunto();
    const descripcion = this.descripcion();
    if (voz) {
      // Con nota de voz no hace falta escribir: se manda VACÍO y SGC pone su propio texto y lo reemplaza al transcribir (EL2e).
    } else {
      if (!asunto.trim()) {
        this.toast.error(this.i18n.t('Escribe un título corto.'));
        return;
      }
      if (!descripcion.trim()) {
        this.toast.error(this.i18n.t('Cuéntanos qué pasó.'));
        return;
      }
    }
    this.submitting.set(true);
    try {
      await this.reportes.enqueueReporte({
        tipo: this.tipo(),
        asunto,
        descripcion,
        fotos: this.fotos().map((f) => f.blob),
        voz: voz
          ? {
              blob: voz,
              duracionSeg: this.vozDur(),
              estado: this.vozEstado() ?? 'pendiente',
              transcripcion: this.vozTranscripcion(),
              resumen: this.vozResumen().length ? this.vozResumen() : null,
            }
          : undefined,
      });
      this.done.set(true);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'No se pudo enviar.');
    } finally {
      this.submitting.set(false);
    }
  }

  /** U4 — datos sin guardar (tras enviar ya no hay nada que perder). */
  tieneDatos(): boolean {
    return !this.done() && !!(this.asunto().trim() || this.descripcion().trim() || this.fotos().length || this.vozBlob());
  }

  finish(): void {
    void this.router.navigate(['/home'], { replaceUrl: true });
  }

  get online(): boolean {
    return this.network.online();
  }
}
