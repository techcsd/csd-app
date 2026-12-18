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
      .select('id, reunion_id, resumen, version, origen, aprobada_at, enviada_at, analisis, transcripcion, hablantes, costo_estimado, procesado_at')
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
      .select('id, texto, responsable_id, fecha, tarea_id')
      .eq('reunion_id', reunionId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as AcuerdoActa[];
  }

  async guardarAcuerdo(a: Pick<AcuerdoActa, 'id' | 'texto' | 'responsable_id' | 'fecha'>): Promise<void> {
    const { error } = await this.client
      .from('reunion_acuerdos')
      .update({ texto: a.texto.trim(), responsable_id: a.responsable_id, fecha: a.fecha || null })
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

  /** Último audio de la reunión: URL firmada del trozo que contiene ese segundo + el desplazamiento dentro del trozo. */
  async audioEn(reunionId: string, segundo: number): Promise<{ url: string; offset: number } | null> {
    const { data: g } = await this.client
      .from('reunion_grabaciones')
      .select('id, audio_borrado_at')
      .eq('reunion_id', reunionId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const gr = g as { id: string; audio_borrado_at: string | null } | null;
    if (!gr || gr.audio_borrado_at) return null;
    const { data: partes } = await this.client.from('reunion_grabacion_partes').select('orden, path, segundos').eq('grabacion_id', gr.id).order('orden');
    const lista = (partes ?? []) as { orden: number; path: string; segundos: number }[];
    let acum = 0;
    for (let i = 0; i < lista.length; i++) {
      const p = lista[i];
      if (segundo < acum + (p.segundos || 0) || i === lista.length - 1) {
        const s = await this.client.storage.from(BUCKET).createSignedUrl(p.path, 3600);
        if (s.error || !s.data?.signedUrl) return null;
        return { url: s.data.signedUrl, offset: Math.max(0, segundo - acum) };
      }
      acum += p.segundos || 0;
    }
    return null;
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
