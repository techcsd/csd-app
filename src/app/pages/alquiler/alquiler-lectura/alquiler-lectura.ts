import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { PhotoSlot } from '../../../shared/ui/photo-slot/photo-slot';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AlquilerService, LecturaIA } from '../../../core/services/alquiler.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { CapturedPhoto } from '../../../core/services/camera.service';
import { AlquilerContratoApp } from '../../../core/models/alquiler.model';
import { etiquetaMomento, fechaLocalISO, fmtHoras, lecturaCreible, MomentoLectura, MOMENTOS_LECTURA } from '../../../core/util/alquiler.util';
import { parseNumeroFlexible } from '../../../core/util/numero';
import { MOTION_DIRECTIVES } from '../../../shared/motion';

/**
 * EM10f — Una lectura: el operador solo toma la foto del horómetro (el motivo viene de la pantalla anterior). La IA lee el
 * número; la persona lo confirma (o lo corrige) y envía. El servidor calcula las horas del día y actualiza la máquina en
 * Flota. Sin señal: se escribe el número a mano y sale por el outbox al volver.
 */
@Component({
  selector: 'app-alquiler-lectura',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PhotoSlot, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './alquiler-lectura.html',
  styleUrl: './alquiler-lectura.scss',
})
export class AlquilerLecturaPage {
  private svc = inject(AlquilerService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private network = inject(NetworkService);

  private id = this.route.snapshot.paramMap.get('id') ?? '';
  readonly momento: MomentoLectura = (MOMENTOS_LECTURA.find((m) => m.id === this.route.snapshot.queryParamMap.get('m'))?.id ?? 'inicio_dia') as MomentoLectura;
  readonly titulo = etiquetaMomento(this.momento);
  contrato = signal<AlquilerContratoApp | null>(null);
  online = this.network.online;
  fmtHoras = fmtHoras;

  foto = signal<CapturedPhoto | null>(null);
  leyendo = signal(false);
  ia = signal<LecturaIA | null>(null);
  /** El número que se enviará (texto: la persona puede escribirlo o corregirlo). */
  valor = signal('');
  /** true si la IA lo leyó y se ve creíble; false = pedimos escribirlo. */
  leyoBien = signal(false);
  editando = signal(false);
  error = signal('');
  enviando = signal(false);
  hecho = signal(false);

  ultimoConocido = computed(() => this.contrato()?.ultimo_horometro ?? this.contrato()?.horometro_entrega ?? null);
  numero = computed(() => parseNumeroFlexible(this.valor()));
  puedeEnviar = computed(() => !!this.foto() && this.numero() !== null && !this.leyendo() && !this.enviando());

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    if (!this.svc.contratos().length) await this.svc.cargar();
    this.contrato.set(this.svc.contrato(this.id));
  }

  async onFoto(f: CapturedPhoto): Promise<void> {
    this.foto.set(f);
    this.error.set('');
    this.ia.set(null);
    this.valor.set('');
    this.leyoBien.set(false);
    this.editando.set(false);
    if (!this.online()) return; // sin señal: se escribe a mano
    this.leyendo.set(true);
    try {
      const r = await this.svc.leerHorometro(f.blob);
      this.ia.set(r);
      if (r && lecturaCreible(r.horometro, r.confianza, this.ultimoConocido())) {
        this.valor.set(String(r.horometro));
        this.leyoBien.set(true);
      }
    } finally {
      this.leyendo.set(false);
    }
  }

  quitarFoto(): void {
    this.foto.set(null);
    this.ia.set(null);
    this.valor.set('');
    this.leyoBien.set(false);
    this.editando.set(false);
  }

  async enviar(): Promise<void> {
    const f = this.foto();
    const n = this.numero();
    if (!f || n === null || this.enviando()) return;
    const min = this.ultimoConocido();
    if (n < 0) {
      this.error.set(this.i18n.t('El horómetro no puede ser negativo.'));
      return;
    }
    if (min !== null && n < min - 0.5) {
      this.error.set(`${this.i18n.t('El horómetro no puede ser menor al último registrado')} (${fmtHoras(min)}).`);
      return;
    }
    this.error.set('');
    this.enviando.set(true);
    try {
      await this.svc.enviarLectura({ contratoId: this.id, fecha: fechaLocalISO(), momento: this.momento, horometro: n, ia: this.ia(), foto: f.blob });
      this.hecho.set(true);
      this.toast.success(this.i18n.t('Listo, ya quedó registrado.'));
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
