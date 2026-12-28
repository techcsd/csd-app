import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName = 'calendar' | 'refresh' | 'pin' | 'video' | 'users' | 'compass' | 'chat' | 'clip' | 'share'
  | 'chats' | 'grupos' | 'persona' | 'ajustes' | 'camara' | 'adjuntar' | 'microfono' | 'enviar' | 'mas' | 'buscar'
  | 'doble-check' | 'check' | 'cerrar' | 'refrescar' | 'atras' | 'menu' | 'emoji' | 'copiar' | 'responder' | 'externo'
  | 'obras' | 'imagen' | 'archivo' | 'nuevo-chat' | 'salir';

/**
 * Icono de trazo (SVG en línea, hereda `currentColor`). Regla AW12: nada de emoji como icono en
 * plantillas. Solo los glifos que hacen falta; agregar uno = agregar una rama en icon.html.
 */
@Component({
  selector: 'app-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './icon.html',
  styles: [':host{display:inline-flex;align-items:center;justify-content:center;line-height:0}'],
})
export class Icon {
  name = input.required<IconName>();
  size = input<number>(20);
}
