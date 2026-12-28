import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AlquilerService, LecturaIA } from '../../../core/services/alquiler.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { AlquilerContratoApp } from '../../../core/models/alquiler.model';
import { PhotoSlot } from '../../../shared/ui/photo-slot/photo-slot';
import { CapturedPhoto } from '../../../core/services/camera.service';
import { fechaLocalISO, lecturaCreible } from '../../../core/util/alquiler.util';
import { parseNumeroFlexible } from '../../../core/util/numero';
import { MOTION_DIRECTIVES } from '../../../shared/motion';
import { reservarEspacioCompa } from '../../../shared/util/compa-safe-bottom';

/**
 * EM10 — combustible de la máquina alquilada (aparte del reporte del día). NO entra al combustible de Flota ni a sus
 * alertas de consumo: va a `alquiler_combustible_registrar` por el outbox.
 */
@Component({
  selector: 'app-alquiler-combustible',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PhotoSlot, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './alquiler-combustible.html',
  styleUrl: './alquiler-combustible.scss',
})
export class AlquilerCombustiblePage {
  private svc = inject(AlquilerService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private network = inject(NetworkService);

  private id = this.route.snapshot.paramMap.get('id') ?? '';
  contrato = signal<AlquilerContratoApp | null>(null);
  online = this.network.online;
  hoy = fechaLocalISO();

  fecha = signal(this.hoy);
  // EM10f — foto del horómetro (la IA la lee; opcional), foto del conduce (opcional) y los galones (dato que se escribe).
  fotoHorometro = signal<CapturedPhoto | null>(null);
  fotoConduce = signal<CapturedPhoto | null>(null);
  horometro = signal('');
  leyendo = signal(false);
  iaLeida = signal<LecturaIA | null>(null);
  ultimo = computed(() => this.contrato()?.ultimo_horometro ?? this.contrato()?.horometro_entrega ?? null);

  async onFotoHorometro(f: CapturedPhoto): Promise<void> {
    this.fotoHorometro.set(f);
    this.horometro.set('');
    if (!this.network.online()) return;
    this.leyendo.set(true);
    try {
      const r = await this.svc.leerHorometro(f.blob);
      this.iaLeida.set(r);
      if (r && lecturaCreible(r.horometro, r.confianza, this.ultimo())) this.horometro.set(String(r.horometro));
    } finally {
      this.leyendo.set(false);
    }
  }
  galones = signal('');
  pagadoPor = signal<'cliente' | 'csd'>('cliente');
  nota = signal('');
  error = signal('');
  enviando = signal(false);
  hecho = signal(false);

  constructor() {
    // La burbuja de Compa tapaba la esquina de «Guardar combustible» (footer fijo).
    reservarEspacioCompa(76);
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    if (!this.svc.contratos().length) await this.svc.cargar();
    const c = this.svc.contrato(this.id);
    this.contrato.set(c);
  }

  async enviar(): Promise<void> {
    if (this.enviando()) return;
    const g = parseNumeroFlexible(this.galones());
    if (g === null || !(g > 0)) {
      this.error.set(this.i18n.t('Los galones deben ser mayores a 0.'));
      return;
    }
    if (this.fecha() > this.hoy) {
      this.error.set(this.i18n.t('No se pueden reportar días futuros.'));
      return;
    }
    this.error.set('');
    this.enviando.set(true);
    try {
      const h = parseNumeroFlexible(this.horometro());
      await this.svc.enviarCombustible({
        contratoId: this.id,
        fecha: this.fecha(),
        galones: g,
        pagadoPor: this.pagadoPor(),
        nota: this.nota(),
        horometro: this.fotoHorometro() && h !== null ? h : null,
        fotoHorometro: this.fotoHorometro()?.blob ?? null,
        fotoConduce: this.fotoConduce()?.blob ?? null,
        ia: this.iaLeida(),
      });
      this.hecho.set(true);
      this.toast.success(this.i18n.t('Combustible guardado.'));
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
