import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { ActaIA, AcuerdoActa, GrabacionLocal, SegmentoTranscripcion } from '../models/grabacion-reunion.model';
import { parseAnalisis, parseTranscripcion } from '../util/grabacion-reunion.util';
import { db } from '../db/app-db';
import { leerErrorEdge } from '../util/error-edge.util';
import { I18nService } from '../i18n/i18n.service';

export interface ParticipanteActa {
  usuario_id: string | null;
  nombre: string | null;
}

export interface GrabacionAudio {
  id: string;
  fecha: string;
  partes: { orden: number; path: string; segundos: number }[];
}

export interface ReunionActaCtx {
  id: string;
  titulo: string;
  organizador_id: string;
  estado: string;
  participantes: ParticipanteActa[];
}

const BUCKET = 'reuniones-audio';

/** EJ4 (app) — lee y edita el acta que la IA armó de una grabación (`reunion_actas` + `reunion_acuerdos`). Online. */
@Injectable({ providedIn: 'root' })
export class ActaIaService {
  private supabase = inject(SupabaseService);
  private i18n = inject(I18nService);

  private get client() {
    return this.supabase.client;
  }

  /** El id de la URL puede ser el de la grabación local (recién terminada) o el de la reunión. */
  async resolver(id: string): Promise<{ local: GrabacionLocal | null; reunionId: string | null }> {
    const local = (await db.grabaciones_reunion.get(id).catch(() => undefined)) ?? null;
    if (local) return { local, reunionId: local.reunionIdSrv ?? null };
    return { local: null, reunionId: id };
  }

  async contexto(reunionId: string): Promise<ReunionActaCtx> {
    const { data, error } = await this.client.rpc('reunion_detalle', { p_id: reunionId });
    if (error) throw new Error(error.message);
    const d = data as { reunion: { id: string; titulo: string; organizador_id: string; estado: string }; participantes: ParticipanteActa[] };
    return { id: d.reunion.id, titulo: d.reunion.titulo, organizador_id: d.reunion.organizador_id, estado: d.reunion.estado, participantes: d.participantes ?? [] };
  }

  async acta(reunionId: string): Promise<ActaIA | null> {
    const { data, error } = await this.client
      .from('reunion_actas')
      .select('*')
      .eq('reunion_id', reunionId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      id: String(r['id']),
      reunion_id: String(r['reunion_id']),
      resumen: (r['resumen'] as string | null) ?? null,
      version: Number(r['version'] ?? 1),
      origen: (r['origen'] as string | null) ?? null,
      aprobada_at: (r['aprobada_at'] as string | null) ?? null,
      enviada_at: (r['enviada_at'] as string | null) ?? null,
      analisis: parseAnalisis(r['analisis']),
      transcripcion: parseTranscripcion(r['transcripcion']) as SegmentoTranscripcion[],
      hablantes: (r['hablantes'] as Record<string, string> | null) ?? null,
      costo_estimado: r['costo_estimado'] == null ? null : Number(r['costo_estimado']),
      procesado_at: (r['procesado_at'] as string | null) ?? null,
    };
  }

  async acuerdos(reunionId: string): Promise<AcuerdoActa[]> {
    const { data, error } = await this.client
      .from('reunion_acuerdos')
      .select('*')
      .eq('reunion_id', reunionId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as AcuerdoActa[];
  }

  async guardarAcuerdo(a: Pick<AcuerdoActa, 'id' | 'texto' | 'responsable_id' | 'fecha' | 'responsable_estado'>): Promise<void> {
    const { error } = await this.client
      .from('reunion_acuerdos')
      // `responsable_estado` solo viaja si el servidor ya tiene la columna (la fila la trae).
      .update({
        texto: a.texto.trim(),
        responsable_id: a.responsable_id,
        fecha: a.fecha || null,
        ...(a.responsable_estado !== undefined ? { responsable_estado: a.responsable_estado } : {}),
      })
      .eq('id', a.id);
    if (error) throw new Error(error.message);
  }

  async agregarAcuerdo(reunionId: string, texto: string, responsableId: string | null, fecha: string | null): Promise<void> {
    const { error } = await this.client.rpc('reunion_acuerdo_crear', {
      p_reunion_id: reunionId,
      p_texto: texto,
      p_responsable_id: responsableId,
      p_fecha: fecha,
    });
    if (error) throw new Error(error.message);
  }

  async guardarResumen(reunionId: string, resumen: string): Promise<void> {
    const { error } = await this.client.rpc('reunion_acta_guardar', { p_reunion_id: reunionId, p_resumen: resumen });
    if (error) throw new Error(error.message);
  }

  /** Aprueba el acta: crea las tareas de los acuerdos con responsable y la marca aprobada/enviada. Devuelve cuántas tareas. */
  async aprobar(reunionId: string): Promise<number> {
    const { data, error } = await this.client.rpc('reunion_acta_aprobar', { p_reunion_id: reunionId });
    if (error) throw new Error(error.message);
    return Number(data ?? 0);
  }

  /** Nombres de los hablantes («Persona 1» = Raykler): se guarda una vez en el acta (si el servidor lo permite). */
  async guardarHablantes(actaId: string, nombres: Record<string, string>): Promise<boolean> {
    const { error } = await this.client.from('reunion_actas').update({ hablantes: nombres }).eq('id', actaId);
    return !error;
  }

  /** EO7 — quién es cada voz, asignado en el SGC (`reunion_hablantes`). Vacío si el servidor aún no lo tiene. */
  async hablantesAsignados(reunionId: string, participantes: ParticipanteActa[]): Promise<Record<string, string>> {
    const { data, error } = await this.client.from('reunion_hablantes').select('etiqueta, usuario_id').eq('reunion_id', reunionId);
    if (error) return {};
    const filas = ((data ?? []) as { etiqueta: string; usuario_id: string | null }[]).filter((f) => !!f.usuario_id);
    if (!filas.length) return {};
    const nombres = new Map(participantes.flatMap((p) => (p.usuario_id && p.nombre ? [[p.usuario_id, p.nombre] as const] : [])));
    const faltan = filas.map((f) => f.usuario_id!).filter((id) => !nombres.has(id));
    if (faltan.length) {
      const { data: u } = await this.client.rpc('usuarios_por_ids', { p_ids: faltan });
      for (const x of (u as { id: string; nombre: string }[] | null) ?? []) nombres.set(x.id, x.nombre);
    }
    return Object.fromEntries(filas.flatMap((f) => (nombres.has(f.usuario_id!) ? [[f.etiqueta, nombres.get(f.usuario_id!)!]] : [])));
  }

  /** ¿El servidor ya tiene la ronda EO (versiones del acta, hablantes, volver a procesar)? */
  /** Misma regla que el servidor (organizador, admin o quien grabó). Sin la ronda EO la RPC no existe → false. */
  async puedeProcesar(reunionId: string): Promise<boolean> {
    const { data, error } = await this.client.rpc('reunion_puede_procesar', { p_reunion_id: reunionId });
    return !error && data === true;
  }

  /** «¿Quién es quién?» — reemplaza todas las asignaciones de la reunión. */
  async asignarHablantes(reunionId: string, asignaciones: { etiqueta: string; usuario_id: string }[]): Promise<void> {
    const { error } = await this.client.rpc('reunion_hablantes_guardar', { p_reunion_id: reunionId, p_asignaciones: asignaciones });
    if (error) throw new Error(error.message);
  }

  async hablantesIds(reunionId: string): Promise<Record<string, string>> {
    const { data } = await this.client.from('reunion_hablantes').select('etiqueta, usuario_id').eq('reunion_id', reunionId);
    return Object.fromEntries(((data ?? []) as { etiqueta: string; usuario_id: string }[]).map((f) => [f.etiqueta, f.usuario_id]));
  }

  /** EO11 — rehace el acta (con la transcripción guardada) o vuelve a transcribir el audio. Devuelve si quedó en espera. */
  async reprocesar(
    reunionId: string,
    modo: 'reanalizar' | 'retranscribir',
    terminos: string[],
    confirmarAprobada: boolean,
  ): Promise<{ enEspera: boolean }> {
    const r = await this.client.functions.invoke('reunion-procesar', {
      body: { reunion_id: reunionId, modo, ...(terminos.length ? { terminos_extra: terminos } : {}), confirmar_aprobada: confirmarAprobada },
    });
    if (r.error) throw new Error((await leerErrorEdge(r.error)).mensaje);
    const d = r.data as { en_espera?: unknown; ya_en_proceso?: unknown } | null;
    return { enEspera: !!(d?.en_espera || d?.ya_en_proceso) };
  }

  /** Grabaciones de la reunión con audio guardado (la más reciente primero). `borradas` = hubo audio y ya no está. */
  async grabaciones(reunionId: string): Promise<{ grabaciones: GrabacionAudio[]; borradas: boolean }> {
    const { data, error } = await this.client
      .from('reunion_grabaciones')
      .select('id, audio_borrado_at, created_at')
      .eq('reunion_id', reunionId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as { id: string; audio_borrado_at: string | null; created_at: string }[];
    const grabaciones: GrabacionAudio[] = [];
    for (const g of filas.filter((f) => !f.audio_borrado_at)) {
      const r = await this.client.from('reunion_grabacion_partes').select('orden, path, segundos').eq('grabacion_id', g.id).order('orden');
      if (r.error) throw new Error(r.error.message);
      const partes = (r.data ?? []) as GrabacionAudio['partes'];
      if (partes.length) grabaciones.push({ id: g.id, fecha: g.created_at, partes });
    }
    return { grabaciones, borradas: !grabaciones.length && filas.some((f) => !!f.audio_borrado_at) };
  }

  /** URLs firmadas (6 h: una reunión larga se escucha con pausas) de todos los trozos, en orden. */
  async audioUrls(paths: string[]): Promise<string[]> {
    const { data, error } = await this.client.storage.from(BUCKET).createSignedUrls(paths, 6 * 3600);
    if (error) throw new Error(error.message);
    return (data ?? []).map((d) => d.signedUrl ?? '');
  }

  async descargarAudio(path: string): Promise<Blob> {
    const { data, error } = await this.client.storage.from(BUCKET).download(path);
    if (error || !data) throw new Error(error?.message ?? this.i18n.t('No se pudo descargar el audio.'));
    return data;
  }

  /** «Pregúntale a la reunión»: edge `reunion-preguntar` → { respuesta }. Lanza con el texto simple del servidor si falla. */
  async preguntar(reunionId: string, pregunta: string, historial: { pregunta: string; respuesta: string }[] = []): Promise<string> {
    const r = await this.client.functions.invoke('reunion-preguntar', { body: { reunion_id: reunionId, pregunta, historial } });
    if (r.error) throw new Error((await leerErrorEdge(r.error)).mensaje);
    const t = (r.data as { respuesta?: string } | null)?.respuesta;
    if (!t) throw new Error(this.i18n.t('La IA no pudo responder. Intenta de nuevo.'));
    return String(t);
  }
}
