import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { SupabaseService } from './supabase.service';
import { NetworkService } from './network.service';
import { ToastService } from './toast.service';
import { NavGuardService } from './nav-guard.service';
import { I18nService } from '../i18n/i18n.service';
import { AVISO_ELEMENTO_YA_NO_ESTA, elementoDeRutaApp, TABLA_DE_ELEMENTO } from '../util/ruta-pendiente.util';

/**
 * EM17 — abre el elemento EXACTO al que apunta una notificación (push o bandeja) o un «Ir al pendiente»: antes de
 * navegar comprueba (con señal) que el elemento siga existiendo; si ya no está, lo dice («Ese elemento ya no está»)
 * en vez de dejar a la persona en una pantalla vacía. Sin señal navega igual (la pantalla destino sabe leer su caché).
 * La navegación pasa por el gate (`NavGuardService`): no saca a nadie de un formulario en curso.
 */
@Injectable({ providedIn: 'root' })
export class RutaPendienteService {
  private supabase = inject(SupabaseService);
  private network = inject(NetworkService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private navGuard = inject(NavGuardService);
  private i18n = inject(I18nService);

  /** ¿Sigue existiendo (y puedo verlo)? `true` ante la duda (sin señal / error de red). */
  async existe(rutaApp: string): Promise<boolean> {
    const el = elementoDeRutaApp(rutaApp);
    if (!el) return true;
    if (!this.network.online()) return true;
    try {
      const { data, error } = await this.supabase.client.from(TABLA_DE_ELEMENTO[el.tipo]).select('id').eq('id', el.id).maybeSingle();
      if (error) return true; // un fallo no prueba que no exista
      return !!data;
    } catch {
      return true;
    }
  }

  /** Abre una ruta YA traducida a la app. Devuelve false si el elemento ya no está (y avisa). */
  async abrirApp(rutaApp: string): Promise<boolean> {
    if (!(await this.existe(rutaApp))) {
      this.toast.show(this.i18n.t(AVISO_ELEMENTO_YA_NO_ESTA), 'info');
      return false;
    }
    this.navGuard.requestNav(() => void this.router.navigateByUrl(rutaApp).catch(() => {}));
    return true;
  }
}
