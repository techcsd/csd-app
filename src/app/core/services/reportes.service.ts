import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { throwSyncError, SyncService } from '../sync/sync.service';
import { UserContextService } from './user-context.service';
import { ToastService } from './toast.service';
import { I18nService } from '../i18n/i18n.service';
import { escaleraCrearReporte, esFirmaNoEncontrada, resumenDeVoz, rutaAudioReporte, VozEstado } from '../util/reporte-voz.util';

/** Matches the crear_reporte_app RPC domain (tipo ∈ 'duda'|'error'|'mejora'). */
export type ReporteTipo = 'error' | 'mejora' | 'duda';

/** Input the "Reportar problema/mejora" form hands to enqueueReporte(). */
export interface ReporteCaptura {
  tipo: ReporteTipo;
  asunto: string;
  descripcion: string;
  /** Optional evidence photos (compressed blobs), uploaded to the `reportes` bucket. */
  fotos?: Blob[];
  /** EL2 — nota de voz (máx. 3 min). Viaja por el outbox como un adjunto más; sin señal el servidor la transcribe después. */
  voz?: {
    blob: Blob;
    duracionSeg: number;
    estado: VozEstado;
    /** Lo que la app ya obtuvo con señal (opcional; el servidor lo vuelve a hacer si falta). */
    transcripcion?: string | null;
    resumen?: string[] | null;
  };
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
  /** EM3 — código legible del ticket (RP-00064); lo pone el servidor al crear. */
  codigo?: string | null;
  asignado_a: string | null;
  editado_en?: string | null;
  duplicado_de?: string | null;
  /** EL2 — 'voz' si nació de una nota de voz. */
  origen?: string | null;
  voz_estado?: VozEstado | null;
  /** El servidor puede guardarlo como lista o como `{ resumen: [...] }`: se normaliza a lista al leerlo. */
  voz_resumen?: string[] | null;
  voz_transcripcion?: string | null;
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
  private ctx = inject(UserContextService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);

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

    // EL2 — la nota de voz va como adjunto del mismo outbox (slot `voz`), con ruta fija desde ya → reintentos idempotentes.
    const voz = input.voz;
    if (voz) {
      fotos.push({
        id: crypto.randomUUID(),
        bucket: 'reportes',
        path: rutaAudioReporte(this.ctx.profile()?.id ?? 'sin-usuario', id, crypto.randomUUID(), voz.blob.type),
        slot: 'voz',
        blob: voz.blob,
      });
    }

    await this.sync.enqueue({
      id,
      tipo_op: 'reporte',
      payload: {
        id,
        tipo: input.tipo,
        asunto,
        descripcion,
        ...(voz
          ? {
              voz_estado: voz.estado,
              voz_duracion: Math.round(voz.duracionSeg),
              voz_transcripcion: voz.transcripcion ?? null,
              voz_resumen: voz.resumen ?? null,
            }
          : {}),
      },
      fotos,
      resumen: { tipo: input.tipo, asunto, ...(voz ? { voz: true } : {}) },
    });
  }

  /**
   * EH7a — «Mis reportes»: los reportes que envié, con lo necesario para saber si aún se pueden editar
   * (abierto y sin asignar). Columnas nuevas tolerantes: sin `editado_en`/`duplicado_de` en el servidor se vuelve a pedir sin ellas.
   */
  async misReportes(usuarioId: string): Promise<MiReporte[]> {
    const base = 'id, tipo, asunto, descripcion, estado, respuesta_admin, created_at, asignado_a';
    const voz = 'origen, voz_estado, voz_resumen, voz_transcripcion';
    const pedir = (cols: string) =>
      this.supabase.client.from('reportes_usuario').select(cols).eq('usuario_id', usuarioId).order('created_at', { ascending: false }).limit(50);
    // Columnas nuevas tolerantes (de más completa a base): sin las de voz / sin editado_en el servidor aún no las tiene.
    // EM3 — `codigo` (RP-00064) existe en el servidor desde em3; si falta, se vuelve a pedir sin él.
    let r = await pedir(`${base}, codigo, editado_en, duplicado_de, ${voz}`);
    if (r.error) r = await pedir(`${base}, editado_en, duplicado_de, ${voz}`);
    if (r.error) r = await pedir(`${base}, editado_en, duplicado_de`);
    if (r.error) r = await pedir(base);
    if (r.error) throw new Error(r.error.message);
    const filas = ((r.data as unknown as MiReporte[]) ?? []).map((x) => ({ ...x, voz_resumen: resumenDeVoz(x.voz_resumen) }));
    return filas;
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

  /** EL2 — la nota de voz de un reporte propio (URL firmada, 1 h) o null si no hay / no se pudo leer. Online. */
  async notaDeVoz(reporteId: string): Promise<{ url: string; duracionSeg: number | null } | null> {
    try {
      // SGC guarda la ruta en `reportes_usuario.voz_audio_path` (bucket `reportes`); RLS: solo el autor y admin.
      const { data, error } = await this.supabase.client.from('reportes_usuario').select('voz_audio_path, voz_duracion_s').eq('id', reporteId).maybeSingle();
      const path = (data as { voz_audio_path?: string | null } | null)?.voz_audio_path;
      if (error || !path) return null;
      const firmada = await this.supabase.client.storage.from('reportes').createSignedUrl(path, 3600);
      const url = firmada.data?.signedUrl ?? null;
      return url ? { url, duracionSeg: (data as { voz_duracion_s?: number | null }).voz_duracion_s ?? null } : null;
    } catch {
      return null;
    }
  }

  private registerHandler(): void {
    this.sync.register('reporte', async (payload, photoPaths) => {
      // La nota de voz (slot `voz`) NO es una foto: se manda como p_audio_path, no dentro de p_fotos.
      const { voz: audioPath, ...soloFotos } = photoPaths;
      const fotos = Object.values(soloFotos).map((path) => ({ storage_path: path }));
      const base = {
        p_id: payload['id'],
        p_tipo: payload['tipo'],
        p_asunto: payload['asunto'],
        p_descripcion: payload['descripcion'],
        p_fotos: fotos,
      };
      const pasos = escaleraCrearReporte(
        base,
        audioPath
          ? {
              blobPath: audioPath,
              duracionSeg: Number(payload['voz_duracion'] ?? 0),
              estado: (payload['voz_estado'] as VozEstado) ?? 'pendiente',
              transcripcion: (payload['voz_transcripcion'] as string | null) ?? null,
              resumen: (payload['voz_resumen'] as string[] | null) ?? null,
            }
          : null,
      );
      // App vieja ↔ RPC nueva y al revés: si el servidor no conoce los parámetros de voz, se degrada un escalón (el texto
      // SIEMPRE llega; mismo p_id en todos los pasos → idempotente).
      let error: { message?: string; code?: string } | null = null;
      for (const args of pasos) {
        const r = await this.supabase.client.rpc('crear_reporte_app', args);
        error = r.error;
        if (!error || !esFirmaNoEncontrada(error)) break;
      }
      // A returned error is a server rejection (validation) → don't retry forever.
      if (error) throwSyncError(error);
      // EM3 — el servidor ya le puso su código: se avisa «Recibimos tu reporte RP-00064» (best-effort, nunca falla el envío).
      void this.avisarCodigo(String(payload['id'] ?? ''));
    });
  }

  /** EM3 — lee el código que el servidor asignó al reporte recién creado y lo muestra. */
  private async avisarCodigo(id: string): Promise<void> {
    const codigo = await this.codigoDe(id);
    if (codigo) this.toast.success(this.i18n.t('Recibimos tu reporte') + ' ' + codigo);
  }

  /** EM3 — código legible (RP-00064) de un reporte propio, o null si el servidor aún no lo tiene / sin permiso. */
  async codigoDe(id: string): Promise<string | null> {
    if (!id) return null;
    try {
      const { data, error } = await this.supabase.client.from('reportes_usuario').select('codigo').eq('id', id).maybeSingle();
      const c = (data as { codigo?: string | null } | null)?.codigo;
      return !error && typeof c === 'string' && c ? c : null;
    } catch {
      return null;
    }
  }
}
