import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { CollapsibleSelect } from '../collapsible-select/collapsible-select';
import { InventarioService, UbicacionBodega } from '../../../core/services/inventario.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/**
 * EB-09 — selector de UBICACIÓN dentro de un almacén (sub-almacenes de Odoo).
 * Solo se pinta si el almacén tiene MÁS DE UNA ubicación activa; con 0/1 no hay nada que elegir
 * y emite `null` (comportamiento de siempre). Por defecto elige la «principal».
 */
@Component({
  selector: 'app-ubicacion-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CollapsibleSelect, TranslatePipe],
  templateUrl: './ubicacion-select.html',
})
export class UbicacionSelect {
  bodegaId = input<string>('');
  label = input<string>('Ubicación');
  selectedId = input<string | null>(null);
  picked = output<string | null>();
  /** Nombre de la ubicación elegida (para rotular el stock: «Hay 26 en Almacén principal»). */
  nombre = output<string>();

  readonly ubicaciones = signal<UbicacionBodega[]>([]);
  readonly mostrar = computed(() => this.ubicaciones().length > 1);
  readonly opciones = computed(() =>
    this.ubicaciones().map((u) => ({ id: u.id, label: u.principal ? `${u.nombre} ★` : u.nombre })),
  );

  onPicked(id: string): void {
    this.nombre.emit(this.ubicaciones().find((u) => u.id === id)?.nombre ?? "");
    this.picked.emit(id);
  }

  constructor(private inventario: InventarioService) {
    effect(() => {
      const b = this.bodegaId();
      untracked(() => void this.cargar(b));
    });
  }

  private async cargar(bodegaId: string): Promise<void> {
    const lista = bodegaId ? await this.inventario.ubicacionesBodega(bodegaId) : [];
    if (bodegaId !== this.bodegaId()) return; // llegó tarde: ya cambiaron de almacén
    this.ubicaciones.set(lista);
    if (lista.length <= 1) {
      this.picked.emit(null);
      this.nombre.emit("");
      return;
    }
    const actual = this.selectedId();
    const elegida = lista.find((u) => u.id === actual) ?? lista.find((u) => u.principal) ?? lista[0];
    this.nombre.emit(elegida.nombre);
    if (elegida.id !== actual) this.picked.emit(elegida.id);
  }
}
