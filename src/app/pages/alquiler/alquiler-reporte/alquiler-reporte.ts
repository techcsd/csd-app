import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { PhotoSlot } from '../../../shared/ui/photo-slot/photo-slot';
import { VoiceRecorder } from '../../../shared/ui/voice-recorder/voice-recorder';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AlquilerService } from '../../../core/services/alquiler.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { ConsentService } from '../../../core/services/consent.service';
import { ReporteVozService } from '../../../core/services/reporte-voz.service';
import { CapturedPhoto } from '../../../core/services/camera.service';
import { AlquilerContratoApp, AlquilerDia, AlquilerReporteForm } from '../../../core/models/alquiler.model';
import {
  ALQUILER_ALMUERZO_DEFAULT_MIN,
  ALQUILER_MAX_DIAS_ATRAS,
  CampoAlquiler,
  ErrorAlquiler,
  fechaLocalISO,
  fmtHoras,
  horometroPropuesto,
  recortarHora,
  resumenDia,
  sumarDias,
  validarReporte,
} from '../../../core/util/alquiler.util';
import { parseNumeroFlexible } from '../../../core/util/numero';
import { MOTION_DIRECTIVES } from '../../../shared/motion';

const MAX_VOZ_SEG = 120;

/**
 * EM10 — Reporte del día de una máquina alquilada (una pregunta por bloque, todo en una pantalla corta). Empezó/terminó,
 * almuerzo (1 h por defecto), horómetro inicial (propuesto: el final del día anterior) y final, qué hizo (texto o voz),
 * número + foto del talonario y combustible. Sale por el OUTBOX con client UUID: sin señal se guarda y llega al volver.
 * Sin foto del talonario se envía igual y el día queda «Falta foto». Corregir un día = mismo día, versión nueva.
 */
@Component({
  selector: 'app-alquiler-reporte',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, PhotoSlot, VoiceRecorder, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './alquiler-reporte.html',
  styleUrl: './alquiler-reporte.scss',
})
export class AlquilerReportePage {
  private svc = inject(AlquilerService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private network = inject(NetworkService);
  private consent = inject(ConsentService);
  private voz = inject(ReporteVozService);

  private id = this.route.snapshot.paramMap.get('id') ?? '';
  contrato = signal<AlquilerContratoApp | null>(null);
  existentes = signal<AlquilerDia[]>([]);
  cargando = signal(true);
  enviando = signal(false);
  hecho = signal(false);
  online = this.network.online;

  hoy = fechaLocalISO();
  readonly maxVoz = MAX_VOZ_SEG;
  readonly almuerzos = [0, 30, 60, 90, 120];

  // Campos
  fecha = signal(this.route.snapshot.queryParamMap.get('fecha') || this.hoy);
  horaInicio = signal('07:00');
  horaFin = signal('16:00');
  almuerzo = signal(ALQUILER_ALMUERZO_DEFAULT_MIN);
  horoInicio = signal('');
  horoFin = signal('');
  queHizo = signal('');
  talonarioNumero = signal('');
  galones = signal('');
  motivoExceso = signal('');
  foto = signal<CapturedPhoto | null>(null);

  // Voz → texto (solo con consentimiento de IA)
  vozProcesando = signal(false);
  vozAviso = signal('');
  puedeVoz = computed(() => this.consent.ia() === true);

  error = signal<ErrorAlquiler | null>(null);

  /** Sin tope de 7 días para el personal de CSD con el módulo (el servidor lo permite). */
  sinTope = computed(() => this.svc.esGestor);
  minFecha = computed(() => (this.sinTope() ? '' : sumarDias(this.hoy, -ALQUILER_MAX_DIAS_ATRAS)));

  private form = computed<AlquilerReporteForm>(() => ({
    contratoId: this.id,
    fecha: this.fecha(),
    horaInicio: this.horaInicio(),
    horaFin: this.horaFin(),
    almuerzoMin: this.almuerzo(),
    horometroInicio: parseNumeroFlexible(this.horoInicio()),
    horometroFin: parseNumeroFlexible(this.horoFin()),
    queHizo: this.queHizo(),
    talonarioNumero: this.talonarioNumero(),
    galones: this.galones().trim() ? parseNumeroFlexible(this.galones()) : null,
    motivoExceso: this.motivoExceso(),
  }));

  resumen = computed(() => resumenDia(this.form()));
  fmtHoras = fmtHoras;
  /** Más de 16 h de horómetro: aparece el campo «motivo». */
  pideMotivo = computed(() => (this.resumen().horasHorometro ?? 0) > 16);
  esCorreccion = computed(() => this.existentes().some((d) => d.fecha === this.fecha()));
  /** La foto ya enviada de ese día (corrección sin foto nueva conserva la anterior en el servidor). */
  tieneFotoPrevia = computed(() => !!this.existentes().find((d) => d.fecha === this.fecha())?.talonario_foto_path);

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    try {
      if (!this.svc.contratos().length) await this.svc.cargar();
      const c = this.svc.contrato(this.id);
      this.contrato.set(c);
      if (c) {
        const r = await this.svc.reportes(c);
        this.existentes.set(r.dias);
        this.aplicarDia();
      }
    } finally {
      this.cargando.set(false);
    }
  }

  /** Al elegir el día: si ya hay un reporte lo precarga (corregir); si no, propone el horómetro del día anterior. */
  aplicarDia(): void {
    const c = this.contrato();
    if (!c) return;
    const previo = this.existentes().find((d) => d.fecha === this.fecha());
    if (previo && previo.horometro_inicio != null) {
      this.horaInicio.set(recortarHora(previo.hora_inicio) || '07:00');
      this.horaFin.set(recortarHora(previo.hora_fin) || '16:00');
      this.almuerzo.set(previo.almuerzo_min ?? ALQUILER_ALMUERZO_DEFAULT_MIN);
      this.horoInicio.set(String(previo.horometro_inicio));
      this.horoFin.set(previo.horometro_fin != null ? String(previo.horometro_fin) : '');
      this.queHizo.set(previo.que_hizo ?? '');
      this.talonarioNumero.set(previo.talonario_numero ?? '');
      this.galones.set(previo.galones != null ? String(previo.galones) : '');
      this.motivoExceso.set(previo.motivo_exceso ?? '');
    } else if (!this.horoInicio()) {
      this.horoInicio.set(String(horometroPropuesto(c)));
    }
  }

  cambiarFecha(v: string): void {
    this.fecha.set(v);
    this.error.set(null);
    this.aplicarDia();
  }

  almuerzoLabel(min: number): string {
    if (min === 0) return this.i18n.t('Sin almuerzo');
    if (min === 60) return this.i18n.t('1 hora');
    if (min < 60) return `${min} min`;
    return `${min / 60} h`;
  }

  onFoto(f: CapturedPhoto): void {
    this.foto.set(f);
  }

  quitarFoto(): void {
    this.foto.set(null);
  }

  /** Voz → texto (`transcribe-now`): lo dicho se agrega a «qué hizo» para que la persona lo revise. */
  async onVoz(blob: Blob | null): Promise<void> {
    if (!blob) return;
    if (!this.online()) {
      this.vozAviso.set(this.i18n.t('Sin señal para pasar tu voz a texto. Escríbelo.'));
      return;
    }
    this.vozProcesando.set(true);
    this.vozAviso.set('');
    try {
      const r = await this.voz.transcribir(blob);
      if (r.ok) {
        const actual = this.queHizo().trim();
        this.queHizo.set(actual ? `${actual} ${r.texto}` : r.texto);
        this.vozAviso.set(this.i18n.t('Revisa lo que entendimos y corrígelo si hace falta.'));
      } else {
        this.vozAviso.set(this.i18n.t('No pudimos pasar tu voz a texto. Escríbelo.'));
      }
    } finally {
      this.vozProcesando.set(false);
    }
  }

  errorDe(campo: CampoAlquiler): string {
    const e = this.error();
    return e && e.campo === campo ? this.i18n.t(e.texto) : '';
  }

  async enviar(): Promise<void> {
    if (this.enviando()) return;
    const c = this.contrato();
    if (!c) return;
    const e = validarReporte(this.form(), { desdeContrato: c.desde, sinTope: this.sinTope() });
    this.error.set(e);
    if (e) {
      this.toast.error(this.i18n.t(e.texto));
      return;
    }
    this.enviando.set(true);
    try {
      await this.svc.enviarReporte(this.form(), this.foto()?.blob ?? null);
      this.hecho.set(true);
    } catch {
      this.toast.error(this.i18n.t('No se pudo guardar. Inténtalo de nuevo.'));
    } finally {
      this.enviando.set(false);
    }
  }

  volver(): void {
    void this.router.navigate(['/alquiler', this.id], { replaceUrl: true });
  }

  back(): void {
    this.location.back();
  }
}
