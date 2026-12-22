import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog/confirm-dialog';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { AlquilerService } from '../../core/services/alquiler.service';
import { UserContextService } from '../../core/services/user-context.service';
import { SessionService } from '../../core/services/session.service';
import { AlquilerContratoApp } from '../../core/models/alquiler.model';
import { esOperador, esSupervisor, fechaLocalISO, fmtHoras } from '../../core/util/alquiler.util';
import { formatFecha } from '../../core/util/fecha';
import { MOTION_DIRECTIVES } from '../../shared/motion';

/**
 * EM10 — «Mis máquinas alquiladas». Es el Inicio de la persona EXTERNA (rol alquiler_externo) y una tarjeta más para
 * nuestro personal con el módulo `alquiler` y para los choferes asignados como operador.
 */
@Component({
  selector: 'app-alquiler',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton, EmptyState, ConfirmDialog, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './alquiler.html',
  styleUrl: './alquiler.scss',
})
export class AlquilerPage {
  private svc = inject(AlquilerService);
  private ctx = inject(UserContextService);
  private session = inject(SessionService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private location = inject(Location);

  contratos = this.svc.contratos;
  fallo = this.svc.fallo;
  cargando = signal(true);
  /** La persona externa no tiene Inicio de obra: aquí no hay «atrás», hay «Salir». */
  externo = this.ctx.esAlquilerExterno;
  confirmarSalir = signal(false);
  nombre = computed(() => this.ctx.nombre().split(/\s+/)[0] ?? '');
  fmtFecha = formatFecha;
  fmtHoras = fmtHoras;

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      const lista = await this.svc.cargar();
      // Aviso «Reporte de alquiler devuelto» llega con /alquiler?id=<contrato>: abre esa máquina.
      const id = this.route.snapshot.queryParamMap.get('id');
      if (id && lista.some((c) => c.id === id)) await this.router.navigate(['/alquiler', id], { replaceUrl: true });
      // Una sola máquina y persona externa: entra directo, es su única pantalla de trabajo.
      else if (this.externo() && lista.length === 1) await this.router.navigate(['/alquiler', lista[0].id], { replaceUrl: true });
    } finally {
      this.cargando.set(false);
    }
  }

  reintentar(): void {
    void this.cargar();
  }

  abrir(c: AlquilerContratoApp): void {
    void this.router.navigate(['/alquiler', c.id]);
  }

  /** «Falta el reporte de hoy» si es operador y no hay un día de hoy cargado. */
  faltaHoy(c: AlquilerContratoApp): boolean {
    return esOperador(c, this.svc.esGestor) && !c.reportes.some((r) => r.fecha === fechaLocalISO());
  }

  devueltos(c: AlquilerContratoApp): number {
    return c.reportes.filter((r) => r.estado === 'devuelto').length;
  }

  esOp(c: AlquilerContratoApp): boolean {
    return (c.papel ?? '').includes('operador');
  }

  esSup(c: AlquilerContratoApp): boolean {
    return esSupervisor(c);
  }

  back(): void {
    this.location.back();
  }

  pedirSalir(): void {
    this.confirmarSalir.set(true);
  }

  async salir(): Promise<void> {
    this.confirmarSalir.set(false);
    await this.session.logout();
    await this.router.navigate(['/auth/login']);
  }
}
