import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

export interface BurbujaOficina {
  clave: string;
  titulo: string;
  cuantos: number;
  /** atrasadas / preguntas = urgente (naranja). */
  urgente: boolean;
}

/**
 * EM2 — «Oficina» de Mi agente en 2,5D con SVG (sin three.js): tu escritorio al centro, una
 * burbuja por tipo de pendiente alrededor; toque → hoja con lo pendiente. Se carga con @defer.
 */
@Component({
  selector: 'app-oficina-agente',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './oficina-agente.html',
  styleUrl: './oficina-agente.scss',
})
export class OficinaAgente {
  readonly burbujas = input.required<BurbujaOficina[]>();
  readonly nombre = input<string>('');
  readonly elegida = output<string>();

  /** Posición fija por índice (4 esquinas del plano); la línea naranja une las urgentes. */
  readonly puestos = computed(() => {
    const pos = [
      { x: 60, y: 70 },
      { x: 260, y: 70 },
      { x: 60, y: 250 },
      { x: 260, y: 250 },
      { x: 130, y: 6 }, // EO1 — «Tu equipo»
    ];
    return this.burbujas().slice(0, 5).map((b, i) => ({ ...b, ...pos[i] }));
  });
}
