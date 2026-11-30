import { Injectable, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { ArranqueService } from './arranque.service';
import { SupabaseService } from './supabase.service';

/**
 * EC5 — estado de la animación de cabecera: preferencia por persona (`animaciones_cabecera`, MISMO campo
 * que la web vía `mis_preferencias()` / `set_mi_preferencia`) y pausa cuando la app pasa a segundo plano
 * (`appStateChange` de Capacitor; en PWA lo cubre `document.hidden`). Sin cola ni tabla propia.
 */
@Injectable({ providedIn: 'root' })
export class CabeceraAnimadaService {
  private supabase = inject(SupabaseService);
  private arranque = inject(ArranqueService);

  private _activa = signal(true); // por defecto encendida (mientras carga o sin capacidad en el servidor)
  readonly activa = this._activa.asReadonly();
  private _enSegundoPlano = signal(false);
  readonly enSegundoPlano = this._enSegundoPlano.asReadonly();

  constructor() {
    this.supabase.client.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') void this.sincronizar();
    });
    if (Capacitor.isNativePlatform()) {
      void App.addListener('appStateChange', (s) => this._enSegundoPlano.set(!s.isActive)).catch(() => {});
    }
  }

  /** Best-effort: si el servidor aún no devuelve la clave, se queda en el default (true). */
  async sincronizar(): Promise<void> {
    try {
      const { data, error } = await this.arranque.preferencias();
      if (error || !data) return;
      const v = (data as { animaciones_cabecera?: unknown }).animaciones_cabecera;
      if (typeof v === 'boolean') this._activa.set(v);
    } catch {
      /* sin red → queda el valor conocido */
    }
  }

  /** Ajustes › «Animaciones de cabecera». Escribe la misma preferencia que la web. */
  async setActiva(valor: boolean): Promise<void> {
    const antes = this._activa();
    this._activa.set(valor);
    const { error } = await this.supabase.client.rpc('set_mi_preferencia', {
      p_clave: 'animaciones_cabecera',
      p_valor: String(valor),
    });
    if (error) {
      this._activa.set(antes);
      throw new Error(error.message);
    }
  }
}

