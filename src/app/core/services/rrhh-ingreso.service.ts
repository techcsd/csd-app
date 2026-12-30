import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { SyncService, throwSyncError } from '../sync/sync.service';
import { IngresoBloque, normalizarIngreso } from '../models/rrhh-ingreso.model';

/**
 * EO2 (app) — «Ingreso» del empleado (checklist). Lee `rrhh_ingreso_detalle`; el propio empleado marca «visto»
 * las herramientas (bloque 4) por el outbox. Si el servidor aún no tiene las RPC, todo devuelve null y la
 * sección no se muestra.
 */
@Injectable({ providedIn: 'root' })
export class RrhhIngresoService {
  private supabase = inject(SupabaseService);
  private sync = inject(SyncService);

  constructor() {
    this.sync.register('rrhh_ingreso_marcar', async (payload) => {
      const { error } = await this.supabase.client.rpc('rrhh_ingreso_marcar', {
        p_item: payload['item'],
        p_estado: 'completado', // «visto» en el bloque 4
        p_documento_id: null,
        p_nota: null,
      });
      if (error) throwSyncError(error);
    });
  }

  /** Sin empleado = el del usuario conectado. */
  async detalle(empleadoId: string | null): Promise<IngresoBloque[] | null> {
    const { data, error } = await this.supabase.client.rpc('rrhh_ingreso_detalle', { p_empleado: empleadoId });
    if (error) return null;
    return normalizarIngreso(data);
  }

  mio(): Promise<IngresoBloque[] | null> {
    return this.detalle(null);
  }

  async marcarVisto(itemId: string): Promise<void> {
    await this.sync.enqueue({
      id: `rrhh-ingreso-visto-${itemId}`,
      tipo_op: 'rrhh_ingreso_marcar',
      payload: { item: itemId },
      resumen: { titulo: 'Tu ingreso' },
    });
  }
}
