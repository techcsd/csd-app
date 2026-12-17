import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { PersonalDocumentosService } from '../../../core/services/personal-documentos.service';
import {
  ASEGURAMIENTO_ESTADO_LABEL,
  AseguramientoFila,
  AseguramientoSolicitudEstado,
} from '../../../core/models/personal-obra.model';
import { formatFechaMedia } from '../../../core/util/fecha';

const ABIERTOS: AseguramientoSolicitudEstado[] = ['por_asegurar', 'faltan_datos', 'baja_pendiente', 'enviado'];

/**
 * EJ6 (app) — «Pólizas pendientes»: lista en modo lectura de la bandeja de Aseguramiento
 * (RRHH) con acciones rápidas «Marcar enviado / asegurado». La bandeja completa
 * (paquete para la aseguradora, pedir lo que falta, PDF de la póliza) es solo web.
 * Gate: submódulo `rrhh.aseguramiento` (el servidor lo vuelve a exigir en cada RPC).
 */
@Component({
  selector: 'app-aseguramiento',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, EmptyState, TranslatePipe],
  templateUrl: './aseguramiento.html',
  styleUrl: './aseguramiento.scss',
})
export class AseguramientoPage implements OnInit {
  private svc = inject(PersonalDocumentosService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private location = inject(Location);
  private ctx = inject(UserContextService);
  network = inject(NetworkService);

  readonly fmtFecha = formatFechaMedia;
  readonly estadoLabel = ASEGURAMIENTO_ESTADO_LABEL;

  filas = signal<AseguramientoFila[]>([]);
  loading = signal(true);
  error = signal('');
  busy = signal<string | null>(null);
  soloAbiertas = signal(true);

  puedeOperar = computed(() => this.ctx.puedeOperarSubmodulo('rrhh.aseguramiento'));
  visibles = computed(() => (this.soloAbiertas() ? this.filas().filter((f) => ABIERTOS.includes(f.estado)) : this.filas()));
  pendientes = computed(() => this.filas().filter((f) => ['por_asegurar', 'faltan_datos', 'baja_pendiente'].includes(f.estado)).length);

  // Formulario «Marcar asegurado»
  asegurando = signal<AseguramientoFila | null>(null);
  poliza = signal('');
  aseguradora = signal('');
  vence = signal('');

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.filas.set(await this.svc.bandeja());
    } catch (e) {
      this.error.set(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo cargar la bandeja.'));
    } finally {
      this.loading.set(false);
    }
  }

  private async cambiar(f: AseguramientoFila, estado: string, extra: { poliza?: string; aseguradora?: string; vence?: string } = {}): Promise<boolean> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión.'));
      return false;
    }
    this.busy.set(f.id);
    try {
      await this.svc.actualizarAseguramiento({ id: f.id, estado, poliza: extra.poliza, aseguradora: extra.aseguradora, vence: extra.vence || null });
      await this.cargar();
      return true;
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo actualizar.'));
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  marcarEnviado(f: AseguramientoFila): Promise<boolean> {
    return this.cambiar(f, 'enviado');
  }

  marcarBaja(f: AseguramientoFila): Promise<boolean> {
    return this.cambiar(f, 'dado_de_baja');
  }

  abrirAsegurado(f: AseguramientoFila): void {
    this.poliza.set(f.poliza_numero ?? '');
    this.aseguradora.set(f.aseguradora ?? '');
    this.vence.set(f.vence ?? '');
    this.asegurando.set(f);
  }

  cancelarAsegurado(): void {
    this.asegurando.set(null);
  }

  async confirmarAsegurado(): Promise<void> {
    const f = this.asegurando();
    if (!f) return;
    if (!this.poliza().trim() || !this.aseguradora().trim()) {
      this.toast.error(this.i18n.t('Para marcar asegurado se necesita el número de póliza y la aseguradora.'));
      return;
    }
    const ok = await this.cambiar(f, 'asegurado', { poliza: this.poliza(), aseguradora: this.aseguradora(), vence: this.vence() });
    if (ok) this.asegurando.set(null);
  }

  back(): void {
    this.location.back();
  }
}
