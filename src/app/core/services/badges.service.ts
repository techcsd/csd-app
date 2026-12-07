import { inject, Injectable, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';

/** DE-07 — detalle del conteo de un módulo (p. ej. inventario: por_recibir/por_despachar). */
export type BadgeDetalle = Record<string, number>;

/**
 * Q2/DE — conteos de pendientes por módulo para los badges del home. DE3: antes
 * cada módulo hacía su propia consulta global (p. ej. inventario contaba TODOS
 * los conduces "despachado" de la empresa, no los MÍOS) → el número del icono no
 * tenía relación con lo que el usuario veía al entrar. Ahora una SOLA llamada a
 * `badges_modulos_app()` (server, por usuario) es la fuente única de verdad:
 * mismo número arriba y adentro, por construcción. Best-effort y solo online;
 * si falla, no muestra badge (no se adivina un número).
 */
@Injectable({ providedIn: 'root' })
export class BadgesService {
  private supabase = inject(SupabaseService);

  private _counts = signal<Record<string, number>>({});
  counts = this._counts.asReadonly();

  /** DE-07 — detalle por módulo (p. ej. `{por_recibir: 3, por_despachar: 12}`). */
  private _detalle = signal<Record<string, BadgeDetalle>>({});
  detalle = this._detalle.asReadonly();

  /** EG4 — caché corta: cada navegación entre módulos llamaba al RPC (200–350 ms). */
  private static readonly TTL_MS = 60_000;
  private ultimaCarga = 0;
  private enVuelo: Promise<void> | null = null;

  /**
   * `force` salta la caché de 60 s: úsalo cuando el usuario ACABA de cambiar algo (se drenó el outbox,
   * llegó un aviso en vivo). Llamadas concurrentes comparten la misma petición.
   */
  load(opts: { force?: boolean } = {}): Promise<void> {
    if (this.enVuelo) return this.enVuelo;
    if (!opts.force && Date.now() - this.ultimaCarga < BadgesService.TTL_MS) return Promise.resolve();
    this.enVuelo = this.cargar().finally(() => {
      this.enVuelo = null;
    });
    return this.enVuelo;
  }

  private async cargar(): Promise<void> {
    try {
      const { data, error } = await this.supabase.client.rpc('badges_modulos_app');
      if (error) throw error;
      const rows = (data ?? []) as { modulo: string; total: number; detalle: BadgeDetalle | null }[];
      const counts: Record<string, number> = {};
      const detalle: Record<string, BadgeDetalle> = {};
      for (const r of rows) {
        counts[r.modulo] = r.total;
        detalle[r.modulo] = r.detalle ?? {};
      }
      this._counts.set(counts);
      this._detalle.set(detalle);
      this.ultimaCarga = Date.now();
    } catch {
      /* best-effort: sin conexión o sin permiso, no se muestra badge */
    }
  }
}
