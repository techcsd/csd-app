import { Injectable, inject, signal } from '@angular/core';
import { ArranqueService } from './arranque.service';
import { SupabaseService } from './supabase.service';

/** EC2 — ids CERRADOS de las secciones ocultables (los valida el servidor: 22023 si no existe). */
export type SeccionDashboard = 'hoy_en_vivo' | 'flujo_pedidos' | 'flota_en_vivo' | 'pulso_obras' | 'flujo_requisicion';

const LOCAL_KEY = 'csd.dashboard.ocultos';

/**
 * EC2 — secciones del Inicio que la persona ocultó. MISMA preferencia que la web
 * (`usuario_preferencias.dashboard_ocultos`, vía `mis_preferencias()` / `set_mi_preferencia`), con espejo local
 * para funcionar sin señal. Hoy solo «Pulso de obras» tiene equivalente en la app.
 */
@Injectable({ providedIn: 'root' })
export class DashboardSeccionesService {
  private supabase = inject(SupabaseService);
  private arranque = inject(ArranqueService);

  private _ocultos = signal<string[]>(this.leerLocal());
  readonly ocultos = this._ocultos.asReadonly();

  constructor() {
    this.supabase.client.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') void this.sincronizar();
    });
  }

  estaOculta(id: SeccionDashboard): boolean {
    return this._ocultos().includes(id);
  }

  async sincronizar(): Promise<void> {
    try {
      const { data, error } = await this.arranque.preferencias();
      if (error || !data) return;
      const v = (data as { dashboard_ocultos?: unknown }).dashboard_ocultos;
      if (Array.isArray(v)) this.fijar(v.filter((x): x is string => typeof x === 'string'));
    } catch {
      /* sin red → queda el espejo local */
    }
  }

  async ocultar(id: SeccionDashboard): Promise<void> {
    await this.escribir(Array.from(new Set([...this._ocultos(), id])));
  }

  async mostrar(id: SeccionDashboard): Promise<void> {
    await this.escribir(this._ocultos().filter((x) => x !== id));
  }

  /** Aplica local primero (inmediato, offline-first) y luego intenta guardar en el servidor. */
  private async escribir(lista: string[]): Promise<void> {
    this.fijar(lista);
    try {
      await this.supabase.client.rpc('set_mi_preferencia', { p_clave: 'dashboard_ocultos', p_valor: JSON.stringify(lista) });
    } catch {
      /* best-effort: el espejo local manda hasta la próxima sincronización */
    }
  }

  private fijar(lista: string[]): void {
    this._ocultos.set(lista);
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(lista));
    } catch {
      /* sin storage */
    }
  }

  private leerLocal(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
}
