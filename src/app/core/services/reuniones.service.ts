import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { CatalogService } from '../sync/catalog.service';
import { AplazarSyncError, PermanentSyncError, SyncService, throwSyncError } from '../sync/sync.service';
import { db } from '../db/app-db';
import { I18nService } from '../i18n/i18n.service';
import {
  ReunionAcuerdoPendiente,
  ReunionCrearInput,
  ReunionDetalle,
  ReunionFiltro,
  ReunionListado,
  ReunionTipo,
} from '../models/reunion.model';

const TOPE_FOTOS = 10;

/**
 * CP8 — Reuniones (app). Reutiliza los RPC del padre tal cual (sql/2026-10-16-
 * cp8-reuniones.sql + cp8b). Las notas van por outbox con CO16 (id creado al
 * abrir la nota) para que sobrevivan la mala señal de obra; el resto es
 * online-only (gestión: crear/listar/ver, no son capturas de campo).
 */
@Injectable({ providedIn: 'root' })
export class ReunionesService {
  private supabase = inject(SupabaseService);
  private sync = inject(SyncService);
  private catalog = inject(CatalogService);
  private i18n = inject(I18nService);

  constructor() {
    this.registerHandler();
  }

  /** Obras para el picker de "Programar desde la app" (F5.3). */
  async obras(): Promise<{ id: string; nombre: string }[]> {
    const data = await this.catalog.refresh<{ id: string; nombre: string }[]>('reuniones_obras', async () => {
      const { data, error } = await this.supabase.client.rpc('directorio_proyectos');
      if (error) throw new Error(error.message);
      return ((data as { id: string; nombre: string }[]) ?? []).map((p) => ({ id: p.id, nombre: p.nombre }));
    });
    return data ?? [];
  }

  async tipos(): Promise<ReunionTipo[]> {
    const { data, error } = await this.supabase.client
      .from('reunion_tipos')
      .select('id, codigo, nombre, color, agenda_default, activo, orden')
      .eq('activo', true)
      .order('orden');
    if (error) throw new Error(error.message);
    return (data as ReunionTipo[]) ?? [];
  }

  async listado(filtro: ReunionFiltro, tipoId: string | null = null, proyectoId: string | null = null): Promise<ReunionListado[]> {
    const { data, error } = await this.supabase.client.rpc('reuniones_listado', {
      p_filtro: filtro,
      p_tipo_id: tipoId,
      p_proyecto_id: proyectoId,
    });
    if (error) throw new Error(error.message);
    return (data as ReunionListado[]) ?? [];
  }

  async detalle(id: string): Promise<ReunionDetalle> {
    const { data, error } = await this.supabase.client.rpc('reunion_detalle', { p_id: id });
    if (error) throw new Error(error.message);
    return data as ReunionDetalle;
  }

  async crear(input: ReunionCrearInput): Promise<string> {
    const { data, error } = await this.supabase.client.rpc('reunion_crear', {
      p_tipo_id: input.tipoId,
      p_titulo: input.titulo,
      p_inicio: input.inicio,
      p_fin: input.fin,
      p_modalidad: input.modalidad,
      p_lugar: input.lugar,
      p_proyecto_id: input.proyectoId,
      p_participantes_usuarios: input.participantesUsuarios,
    });
    if (error) throw new Error(error.message);
    return data as string;
  }

  /** "Mis acuerdos de reuniones anteriores" — solo los MÍOS pendientes, no el arreglo completo de la ficha. */
  async acuerdosPendientesMios(): Promise<ReunionAcuerdoPendiente[]> {
    const { data, error } = await this.supabase.client.rpc('reunion_acuerdos_pendientes_mios');
    if (error) throw new Error(error.message);
    return (data as ReunionAcuerdoPendiente[]) ?? [];
  }

  /**
   * Guarda (crea/edita) MI nota de esta reunión por el outbox (id estable: 1 nota por reunión y usuario).
   * Las fotos van aparte, una op por foto (`fotoAgregar`).
   */
  async notaGuardar(reunionId: string, texto: string): Promise<void> {
    await this.sync.enqueue({
      id: `reunion-nota-${reunionId}`,
      tipo_op: 'reunion_nota',
      capturado_en: new Date().toISOString(),
      payload: { reunion_id: reunionId, texto },
      resumen: { titulo: 'Nota de reunión' },
    });
  }

  /**
   * EO4 — cada foto es su propia op: ninguna pisa a otra. `grabacionLocalId` cubre la grabación empezada sin
   * señal (la reunión aún no existe en el servidor; la op espera a que exista).
   */
  async fotoAgregar(destino: { reunionId: string | null | undefined; grabacionLocalId?: string }, foto: Blob, yaEnServidor = 0): Promise<void> {
    const reunionId = destino.reunionId ?? null;
    const clave = reunionId ?? destino.grabacionLocalId;
    if (!clave) throw new Error(this.i18n.t('No se pudo guardar la foto.'));
    if (yaEnServidor + (await this.fotosPendientes(reunionId, destino.grabacionLocalId)) >= TOPE_FOTOS) {
      throw new Error(this.i18n.t('Ya hay 10 fotos en esta reunión.'));
    }
    const id = globalThis.crypto.randomUUID();
    await this.sync.enqueue({
      id: `reunion-foto-${id}`,
      tipo_op: 'reunion_nota_foto',
      capturado_en: new Date().toISOString(),
      payload: { reunion_id: reunionId, grabacion_local_id: destino.grabacionLocalId ?? null },
      fotos: [{ id, bucket: 'reuniones', path: `nota/${clave}/${id}.jpg`, slot: 'foto', blob: foto }],
      resumen: { titulo: 'Foto de pizarra' },
    });
  }

  /** Fotos de esa reunión que todavía no han subido. */
  async fotosPendientes(reunionId: string | null, grabacionLocalId?: string): Promise<number> {
    const ops = await db.outbox.toArray();
    return ops.filter(
      (o) =>
        o.tipo_op === 'reunion_nota_foto' &&
        ((!!reunionId && o.payload['reunion_id'] === reunionId) || (!!grabacionLocalId && o.payload['grabacion_local_id'] === grabacionLocalId)),
    ).length;
  }

  async fotoQuitar(fotoId: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('reunion_nota_foto_quitar', { p_id: fotoId });
    if (error) throw new Error(error.message);
  }

  /** URL firmada (1h) de una foto de nota (bucket privado `reuniones`). Capability-safe. */
  async fotoNotaUrl(path: string): Promise<string | null> {
    try {
      const { data, error } = await this.supabase.client.storage.from('reuniones').createSignedUrl(path, 3600);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    } catch {
      return null;
    }
  }

  /** Usuario para el picker de participantes (reusa `buscar_usuarios`, igual que el resto de la app). */
  async buscarUsuarios(term: string): Promise<{ id: string; nombre: string; email: string | null }[]> {
    const t = term.trim();
    if (t.length < 2) return [];
    const { data, error } = await this.supabase.client.rpc('buscar_usuarios', { p_term: t });
    if (error) return [];
    return (data as { id: string; nombre: string; email: string | null }[]) ?? [];
  }

  private registerHandler(): void {
    this.sync.register('reunion_nota', async (payload, photoPaths) => {
      const { error } = await this.supabase.client.rpc('reunion_nota_guardar', {
        p_reunion_id: payload['reunion_id'],
        p_texto: payload['texto'] ?? '',
        p_foto_path: photoPaths['pizarra'] ?? null,
      });
      if (error) throwSyncError(error);
    });
    this.sync.register('reunion_nota_foto', async (payload, photoPaths) => {
      let reunionId = payload['reunion_id'] as string | null;
      if (!reunionId) {
        const rec = await db.grabaciones_reunion.get(String(payload['grabacion_local_id']));
        if (!rec) throw new PermanentSyncError('La grabación de esta foto se descartó.', 'validacion');
        reunionId = rec.reunionIdSrv ?? null;
        if (!reunionId) throw new AplazarSyncError('La foto espera a que la reunión se cree en el servidor.');
      }
      // El servidor exige `nota/<reunión>/…`; la foto tomada sin señal subió bajo el id local de la grabación.
      const subida = photoPaths['foto'];
      const ruta = `nota/${reunionId}/${subida.split('/').pop()}`;
      if (ruta !== subida) {
        const mv = await this.supabase.client.storage.from('reuniones').move(subida, ruta);
        // Reintento: el destino ya existe (se movió antes).
        if (mv.error && !/exist|duplicate|not.?found/i.test(mv.error.message)) throwSyncError(mv.error);
      }
      const { error } = await this.supabase.client.rpc('reunion_nota_foto_agregar', {
        p_reunion_id: reunionId,
        p_path: ruta,
      });
      if (!error) return;
      if (/PGRST202|42883/.test(error.code ?? '')) throw new AplazarSyncError('La foto se enviará cuando el servidor acepte varias fotos.');
      throwSyncError(error);
    });
  }
}
