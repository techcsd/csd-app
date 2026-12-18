import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** EK3 — shell de CSD Chat: contenido + barra de pestañas inferior (Chats, Grupos, Personas, Ajustes). */
@Component({
  selector: 'app-chat-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  templateUrl: './chat-shell.html',
  styleUrl: './chat-shell.scss',
})
export class ChatShell {
  readonly tabs = [
    { ruta: '/chats', icono: '💬', etiqueta: 'Chats' },
    { ruta: '/grupos', icono: '👥', etiqueta: 'Grupos' },
    { ruta: '/personas', icono: '🧑', etiqueta: 'Personas' },
    { ruta: '/ajustes', icono: '⚙️', etiqueta: 'Ajustes' },
  ];
}
