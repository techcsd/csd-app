import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { Icon, IconName } from '../../../shared/ui/icon/icon';

/** EK3 — shell de CSD Chat: contenido + barra de pestañas inferior (Chats, Grupos, Personas, Ajustes). */
@Component({
  selector: 'app-chat-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe, Icon],
  templateUrl: './chat-shell.html',
  styleUrl: './chat-shell.scss',
})
export class ChatShell {
  // EM7 — íconos SVG de trazo (antes emojis); la pestaña activa lleva fondo píldora.
  readonly tabs: { ruta: string; icono: IconName; etiqueta: string }[] = [
    { ruta: '/chats', icono: 'chats', etiqueta: 'Chats' },
    { ruta: '/grupos', icono: 'grupos', etiqueta: 'Grupos' },
    { ruta: '/personas', icono: 'persona', etiqueta: 'Personas' },
    { ruta: '/ajustes', icono: 'ajustes', etiqueta: 'Ajustes' },
  ];
}
