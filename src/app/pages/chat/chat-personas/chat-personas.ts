import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { InventarioService, UsuarioBusqueda } from '../../../core/services/inventario.service';
import { MensajesService } from '../../../core/services/mensajes.service';
import { ToastService } from '../../../core/services/toast.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { iniciales, tonoAvatar } from '../../../shared/util/avatar';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** EK3 — pestaña «Personas» de CSD Chat: busca a alguien y abre (o crea) la conversación directa. */
@Component({
  selector: 'app-chat-personas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, EmptyState, TranslatePipe, Icon],
  templateUrl: './chat-personas.html',
  styleUrl: './chat-personas.scss',
})
export class ChatPersonas {
  private inventario = inject(InventarioService);
  private mensajes = inject(MensajesService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);

  iniciales = iniciales;
  tono = tonoAvatar;
  busqueda = signal('');
  resultados = signal<UsuarioBusqueda[]>([]);
  buscando = signal(false);
  buscado = signal(false);

  async buscar(texto: string): Promise<void> {
    this.busqueda.set(texto);
    const term = texto.trim();
    if (term.length < 2) {
      this.resultados.set([]);
      this.buscado.set(false);
      return;
    }
    this.buscando.set(true);
    try {
      this.resultados.set(await this.inventario.buscarUsuarios(term));
      this.buscado.set(true);
    } catch {
      this.toast.error(this.i18n.t('No pudimos buscar personas. Revisa tu conexión.'));
    } finally {
      this.buscando.set(false);
    }
  }

  async abrir(u: UsuarioBusqueda): Promise<void> {
    try {
      const id = await this.mensajes.crearConversacionDirecta(u.id);
      void this.router.navigate(['/mensajes', id]);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo iniciar la conversación.'));
    }
  }
}
