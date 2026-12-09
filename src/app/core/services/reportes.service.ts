import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { throwSyncError, SyncService } from '../sync/sync.service';

/** Matches the crear_reporte_app RPC domain (tipo ∈ 'duda'|'error'|'mejora'). */
export type ReporteTipo = 'error' | 'mejora' | 'duda';

/** Input the "Reportar problema/mejora" form hands to enqueueReporte(). */
export interface ReporteCaptura {
  tipo: ReporteTipo;
  asunto: string;
  descripcion: string;
  /** Optional evidence photos (compressed blobs), uploaded to the `reportes` bucket. */
  fotos?: Blob[];
}

/** EH7a — un reporte propio, tal como lo ve su autor. */
export interface MiReporte {
  id: string;
  tipo: ReporteTipo | string;
  asunto: string;
  descripcion: string;
  estado: string;
  respuesta_admin: string | null;
  created_at: string;
  asignado_a: string | null;
  editado_en?: string | null;
  duplicado_de?: string | null;
}

/** EH7a — ¿el autor todavía puede editarlo? (abierto y nadie lo tomó; el servidor lo vuelve a validar). */
export function puedeEditarReporte(r: Pick<MiReporte, 'estado' | 'asignado_a'>): boolean {
  return r.estado === 'abierto' && !r.asignado_a;
}

/**
 * App feedback write path (pilot users report a problem / suggestion / question).
 * Mirrors MantenimientosService: the report is enqueued in the offline outbox and
 * committed by the registered handler (crear_reporte_app, idempotent by p_id) as
 * soon as there's connectivity. Photo-less op — no fotos on the enqueue.
 */
@Injectable({ providedIn: 'root' })
export class ReportesService {
  private supabase = inject(SupabaseService);
  private sync = inject(SyncService);

  constructor() {
    this.registerHandler();
  }

  /** Queue an app report. Works fully offline; syncs when there's signal. */
  async enqueueReporte(input: ReporteCaptura): Promise<void> {
    const id = crypto.randomUUID();
    const asunto = input.asunto.trim();
    const descripcion = input.descripcion.trim();

    const fotos = (input.fotos ?? []).map((blob, i) => ({
      id: crypto.randomUUID(),
      bucket: 'reportes',
      path: `${id}/foto_${i}.jpg`,
      slot: `foto_${i}`,
      blob,
    }));

    await this.sync.enqueue({
      id,
      tipo_op: 'reporte',
      payload: { id, tipo: input.tipo, asunto, descripcion },
      fotos,
      resumen: { tipo: input.tipo, asunto },
    });
  }

  /**
   * EH7a — «Mis reportes»: los reportes que envié, con lo necesario para saber si aún se pueden editar
   * (abierto y sin asignar). Columnas nuevas tolerantes: sin `editado_en`/`duplicado_de` en el servidor se vuelve a pedir sin ellas.
   */
  async misReportes(usuarioId: string): Promise<MiReporte[]> {
    const base = 'id, tipo, asunto, descripcion, estado, respuesta_admin, created_at, asignado_a';
    const pedir = (cols: string) =>
      this.supabase.client.from('reportes_usuario').select(cols).eq('usuario_id', usuarioId).order('created_at', { ascending: false }).limit(50);
    let r = await pedir(`${base}, editado_en, duplicado_de`);
    if (r.error) r = await pedir(base);
    if (r.error) throw new Error(r.error.message);
    return (r.data as unknown as MiReporte[]) ?? [];
  }

  /** EH7a — edita asunto y descripción de un reporte propio (RPC `reporte_usuario_editar`; el servidor valida abierto + sin tomar). */
  async editarReporte(id: string, asunto: string, descripcion: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('reporte_usuario_editar', {
      p_id: id,
      p_asunto: asunto.trim(),
      p_descripcion: descripcion.trim(),
    });
    if (error) throw new Error(error.message);
  }

  private registerHandler(): void {
    this.sync.register('reporte', async (payload, photoPaths) => {
      const fotos = Object.values(photoPaths).map((path) => ({ storage_path: path }));
      const { error } = await this.supabase.client.rpc('crear_reporte_app', {
        p_id: payload['id'],
        p_tipo: payload['tipo'],
        p_asunto: payload['asunto'],
        p_descripcion: payload['descripcion'],
        p_fotos: fotos,
      });
      // A returned error is a server rejection (validation) → don't retry forever.
      if (error) throwSyncError(error);
    });
  }
}
