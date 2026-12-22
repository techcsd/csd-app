import { inject, Injectable, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';

/**
 * EM16 — interruptor «solo artículos de Odoo» (SGC `sgc.solo_articulos_odoo()`, lee `config_entorno`). APAGADO por
 * defecto: si el servidor aún no lo tiene o falla, queda apagado y NO se esconde nada. Mismo contrato que la web.
 */
@Injectable({ providedIn: 'root' })
export class SoloOdooService {
  private supabase = inject(SupabaseService);
  private _activo = signal(false);
  readonly activo = this._activo.asReadonly();
  private cargado = false;

  /** Carga el valor una sola vez por sesión (best-effort). */
  async asegurar(): Promise<void> {
    if (this.cargado) return;
    this.cargado = true;
    try {
      const { data } = await this.supabase.client.rpc('solo_articulos_odoo');
      this._activo.set(data === true);
    } catch {
      /* apagado */
    }
  }
}

/**
 * ¿Se puede elegir este artículo? Con el interruptor apagado, todos. Encendido, solo los vinculados a Odoo
 * (`odoo_product_id`) o el que ya estaba elegido. `undefined` = el dato no vino (caché de una versión vieja o un RPC
 * que no lo trae): NO se esconde (solo `null`/0 confirma que no tiene vínculo).
 */
export function articuloSeleccionable(a: { id: string; odoo_product_id?: number | null }, soloOdoo: boolean, seleccionadoId: string | null = null): boolean {
  if (!soloOdoo) return true;
  if (a.id === seleccionadoId) return true;
  if (a.odoo_product_id === undefined) return true;
  return !!a.odoo_product_id;
}
