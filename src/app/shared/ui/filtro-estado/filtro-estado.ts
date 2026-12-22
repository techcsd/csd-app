import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { LocalStore } from '../../../core/services/local-store.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { alternarEstado, claveFiltroEstado, leerSeleccionGuardada, OpcionEstado } from '../../../core/util/filtro-estado.util';

/**
 * EM11.3 — botón «Filtrar por estado» con chips de selección múltiple. Recuerda la elección por pantalla
 * (LocalStore → Preferences en el teléfono, localStorage en la PWA). Sin selección = todos los estados.
 * El padre filtra su lista con `filtrarPorEstado(items, seleccion(), …)`.
 */
@Component({
  selector: 'app-filtro-estado',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './filtro-estado.html',
  styleUrl: './filtro-estado.scss',
})
export class FiltroEstado {
  private store = inject(LocalStore);

  /** Identifica la pantalla en Preferences (`filtro_estado.<pantalla>`). */
  pantalla = input.required<string>();
  opciones = input.required<OpcionEstado[]>();
  /** Estados elegidos (two-way). Vacío = todos. */
  seleccion = model<string[]>([]);

  abierto = signal(false);
  private cargado = false;

  cuantos = computed(() => this.seleccion().length);

  constructor() {
    // Lee lo recordado una sola vez al conocer la pantalla.
    effect(() => {
      const p = this.pantalla();
      if (this.cargado) return;
      this.cargado = true;
      void this.store.get(claveFiltroEstado(p)).then((raw) => {
        const guardada = leerSeleccionGuardada(raw);
        if (guardada.length) untracked(() => this.seleccion.set(guardada));
      });
    });
  }

  alternar(valor: string): void {
    this.cambiar(alternarEstado(this.seleccion(), valor));
  }

  limpiar(): void {
    this.cambiar([]);
  }

  private cambiar(nueva: string[]): void {
    this.seleccion.set(nueva);
    void this.store.set(claveFiltroEstado(this.pantalla()), JSON.stringify(nueva)).catch(() => {});
  }
}
