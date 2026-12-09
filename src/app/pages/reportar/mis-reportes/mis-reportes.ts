import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MiReporte, puedeEditarReporte, ReportesService } from '../../../core/services/reportes.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { NetworkService } from '../../../core/services/network.service';
import { ToastService } from '../../../core/services/toast.service';
import { formatFechaHumana } from '../../../core/util/fecha';

/**
 * EH7a — «Mis reportes»: lo que envié a administración y su estado. Mientras un reporte esté ABIERTO y nadie lo haya
 * tomado, el autor puede editar el asunto y la descripción (RPC `reporte_usuario_editar`); si el servidor aún no la
 * tiene, «Guardar» falla con un aviso y el resto sigue igual (solo lectura). Las fotos no se editan (el contrato del
 * servidor solo cambia asunto y descripción).
 */
@Component({
  selector: 'app-mis-reportes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, EmptyState, TranslatePipe],
  templateUrl: './mis-reportes.html',
  styleUrl: './mis-reportes.scss',
})
export class MisReportesPage {
  private reportes = inject(ReportesService);
  private ctx = inject(UserContextService);
  private network = inject(NetworkService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private location = inject(Location);
  private router = inject(Router);

  lista = signal<MiReporte[]>([]);
  loading = signal(true);
  error = signal(false);
  editandoId = signal<string | null>(null);
  asunto = signal('');
  descripcion = signal('');
  guardando = signal(false);
  fmtFecha = formatFechaHumana;
  puedeEditar = puedeEditarReporte;
  online = this.network.online;

  constructor() {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const id = this.ctx.profile()?.id;
      this.lista.set(id ? await this.reportes.misReportes(id) : []);
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  etiquetaEstado(r: MiReporte): string {
    if (r.duplicado_de) return this.i18n.t('Duplicado');
    if (r.estado === 'resuelto') return this.i18n.t('Resuelto');
    if (r.estado === 'descartado') return this.i18n.t('Descartado');
    return r.asignado_a ? this.i18n.t('En atención') : this.i18n.t('Abierto');
  }

  editar(r: MiReporte): void {
    this.editandoId.set(r.id);
    this.asunto.set(r.asunto);
    this.descripcion.set(r.descripcion);
  }

  cancelar(): void {
    this.editandoId.set(null);
  }

  async guardar(r: MiReporte): Promise<void> {
    if (this.guardando()) return;
    if (!this.asunto().trim() || !this.descripcion().trim()) {
      this.toast.error(this.i18n.t('El título y la descripción no pueden quedar vacíos.'));
      return;
    }
    this.guardando.set(true);
    try {
      await this.reportes.editarReporte(r.id, this.asunto(), this.descripcion());
      this.toast.success(this.i18n.t('Reporte actualizado.'));
      this.editandoId.set(null);
      await this.cargar();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo guardar el cambio.'));
    } finally {
      this.guardando.set(false);
    }
  }

  nuevo(): void {
    void this.router.navigate(['/reportar']);
  }

  back(): void {
    this.location.back();
  }
}
