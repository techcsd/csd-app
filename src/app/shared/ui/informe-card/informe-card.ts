import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NavGuardService } from '../../../core/services/nav-guard.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { construirInforme, InformeVista } from '../../../core/util/informe-md.util';
import { rutaPendienteDeWeb } from '../../../core/util/ruta-pendiente.util';

/**
 * EM13 — informe del agente como TARJETA: números grandes, «Lo que necesita tu atención» con «Ir» por sección y «Ver
 * detalle» para el resto. Recibe el markdown tal cual lo manda el servidor (los viejos con `##` y tablas también se
 * convierten). Componente aparte y reutilizable: el hilo de Mensajes solo lo monta (`<app-informe-card [texto]="…" />`),
 * y Mi agente puede usarlo con `(ir)` para su propio «Ir al pendiente».
 */
@Component({
  selector: 'app-informe-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './informe-card.html',
  styleUrl: './informe-card.scss',
})
export class InformeCard {
  private router = inject(Router);
  private navGuard = inject(NavGuardService);

  /** Markdown del informe (`## Título`, `### Sección`, listas, tablas). */
  texto = input.required<string>();
  /** Se emite con la ruta de la app al tocar «Ir» (además de navegar). */
  ir = output<string>();

  vista = computed<InformeVista>(() => construirInforme(this.texto()));
  detalleAbierto = signal(false);
  /** ¿Hay algo detrás de «Ver detalle»? */
  hayDetalle = computed(() => this.vista().resto.length > 0);

  alternarDetalle(): void {
    this.detalleAbierto.set(!this.detalleAbierto());
  }

  irA(ruta: string | undefined): void {
    if (!ruta) return;
    // Las rutas del servidor son web; el mismo mapa que usan las notificaciones las traduce a la app.
    const dest = rutaPendienteDeWeb(ruta).ruta ?? ruta;
    this.ir.emit(dest);
    this.navGuard.requestNav(() => void this.router.navigateByUrl(dest).catch(() => {}));
  }
}
