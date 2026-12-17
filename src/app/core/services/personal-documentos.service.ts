import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { I18nService } from '../i18n/i18n.service';
import { SyncService, throwSyncError } from '../sync/sync.service';
import { CatalogService } from '../sync/catalog.service';
import { PlantillasDocumentoService } from './plantillas-documento.service';
import { PersonalObraService } from './personal-obra.service';
import { VARIABLES_CONTRATO, PlantillaDocumento } from '../models/plantilla-documento.model';
import {
  AseguramientoFila,
  NACIONALIDAD_LABEL,
  PersonalDocCategoria,
  PersonalDocumento,
  PersonalObra,
} from '../models/personal-obra.model';
import { clavesFaltantes, construirValoresAuto, valoresParaHuecos } from '../utils/plantilla-merge.util';
import { llenarDocx } from '../utils/docx-llenar.util';

const BUCKET = 'personal-obra';
const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Claves que NUNCA llena el sistema solo: se escriben a mano en cada documento (montos, notario, EPP…). */
export const CLAVES_A_MANO: ReadonlySet<string> = new Set(
  VARIABLES_CONTRATO.filter((v) => v.origen === 'manual').map((v) => v.key),
);
/** Claves que, si se piden y se escriben, se guardan en la ficha (casilla «Guardar en la ficha»). */
export const CLAVES_DE_FICHA: Record<string, 'domicilio' | 'tarifa_hora'> = {
  trabajador_domicilio: 'domicilio',
  trabajador_tarifa_hora: 'tarifa_hora',
};

export interface PreparacionDoc {
  plantilla: PlantillaDocumento;
  huecos: string[];
  /** Lo que el sistema ya llenó solo. */
  auto: Record<string, string>;
  /** Lo que debía llenar el sistema y no tiene (se pide una vez). */
  faltantes: string[];
  /** Lo que se escribe a mano en este documento (montos, notario…). */
  aMano: string[];
}

export interface SolicitudAseguramiento {
  id: string;
  tipo: 'alta' | 'baja';
  estado: string;
  falta_texto: string | null;
  poliza_numero: string | null;
  aseguradora: string | null;
  vence: string | null;
}

/** Etiqueta legible de una clave de variable (para pedir lo que falta). */
export function etiquetaDeClave(clave: string): string {
  return VARIABLES_CONTRATO.find((v) => v.key === clave)?.label ?? clave.replace(/_/g, ' ');
}

/**
 * EJ6 (app) — documentos legales del expediente (contrato por obra, descargos, renuncia):
 * generar el Word real lleno desde la plantilla, compartirlo, subir la copia firmada
 * (por el outbox: funciona sin señal) y el circuito de aseguramiento (Yonairy).
 * Generar necesita red (baja la plantilla); subir la copia firmada y responder no.
 */
@Injectable({ providedIn: 'root' })
export class PersonalDocumentosService {
  private supabase = inject(SupabaseService);
  private sync = inject(SyncService);
  private catalog = inject(CatalogService);
  private plantillas = inject(PlantillasDocumentoService);
  private personal = inject(PersonalObraService);
  private i18n = inject(I18nService);

  private get client() {
    return this.supabase.client;
  }

  constructor() {
    // Copia firmada del documento legal: la foto/PDF ya la subió el outbox al bucket; aquí se marca `firmado`
    // (esto crea solo el alta/baja de aseguramiento en el servidor). Idempotente: re-marcar no cambia nada.
    this.sync.register('personal_doc_firmado', async (payload, photoPaths) => {
      const path = photoPaths['firmado'];
      if (!path) return;
      const { error } = await this.client
        .from('personal_documentos')
        .update({
          estado: 'firmado',
          firmado_path: path,
          firmado_at: String(payload['capturado_en'] ?? new Date().toISOString()),
          firmado_por: payload['usuario_id'] ?? null,
        })
        .eq('id', payload['doc_id']);
      if (error) throwSyncError(error);
      this.catalog.invalidate(`personal_docs_${payload['personal_id']}`);
    });

    // «Responder lo que falta» (aseguramiento): texto simple, sin fotos.
    this.sync.register('aseguramiento_responder', async (payload) => {
      const { error } = await this.client.rpc('aseguramiento_responder', {
        p_id: payload['id'],
        p_respuesta: payload['respuesta'],
      });
      if (error) throwSyncError(error);
    });
  }

  // ── Documentos legales ───────────────────────────────────────────────────────────

  /** Documentos de la persona (más reciente primero); cacheado para leerlo sin señal. */
  async listar(personalId: string): Promise<PersonalDocumento[]> {
    const data = await this.catalog.refresh<PersonalDocumento[]>(`personal_docs_${personalId}`, async () => {
      const { data, error } = await this.client
        .from('personal_documentos')
        .select('*')
        .eq('personal_id', personalId)
        .order('generado_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as PersonalDocumento[];
    });
    return data ?? [];
  }

  private async plantillaDe(categoria: PersonalDocCategoria): Promise<PlantillaDocumento | null> {
    const { data, error } = await this.client
      .from('plantillas_documento')
      .select('id, nombre, categoria, contenido_html, campos, origen, activo, es_default, docx_path, huecos, version, created_at')
      .eq('categoria', categoria)
      .eq('activo', true)
      .order('es_default', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    return ((data ?? [])[0] as unknown as PlantillaDocumento | undefined) ?? null;
  }

  /** Valores que el sistema resuelve solo para esta persona. */
  async valoresAuto(p: PersonalObra): Promise<Record<string, string>> {
    const empresa = await this.plantillas.getEmpresa().catch(() => null);
    let maestro: { nombre: string; documento: string } | null = null;
    if (p.maestro_id) {
      const m = await this.personal.getById(p.maestro_id).catch(() => null);
      if (m) maestro = { nombre: `${m.nombre} ${m.apellido ?? ''}`.trim(), documento: m.documento_numero ?? '' };
    }
    return construirValoresAuto({
      empresa,
      persona: {
        nombre: p.nombre,
        apellido: p.apellido,
        documento_numero: p.documento_numero,
        cargo: p.cargo?.nombre ?? null,
        telefono: p.telefono,
        nacionalidad: NACIONALIDAD_LABEL[p.nacionalidad] ?? p.nacionalidad,
        domicilio: p.domicilio,
        tarifa_hora: p.tarifa_hora,
        fecha_nacimiento: p.fecha_nacimiento,
      },
      maestro,
      obra: { nombre: p.proyecto?.nombre ?? null },
      hoyIso: new Date().toISOString().slice(0, 10),
    });
  }

  async preparar(p: PersonalObra, categoria: PersonalDocCategoria): Promise<PreparacionDoc> {
    const plantilla = await this.plantillaDe(categoria);
    if (!plantilla || !plantilla.docx_path || !plantilla.huecos?.length) {
      throw new Error(this.i18n.t('Esta plantilla todavía no está cargada. Avisa a Tecnología para cargar las plantillas legales.'));
    }
    const auto = await this.valoresAuto(p);
    const huecos = plantilla.huecos;
    const faltantes = clavesFaltantes(huecos, auto, CLAVES_A_MANO);
    const aMano = [...new Set(huecos.filter((k) => k && !auto[k] && CLAVES_A_MANO.has(k)))];
    return { plantilla, huecos, auto, faltantes, aMano };
  }

  /**
   * Genera el .docx lleno (formato original), lo guarda en el expediente y crea el registro (estado `generado`).
   * `extra` = lo escrito a mano o pedido ahora; `guardarEnFicha` guarda domicilio/tarifa para no volver a pedirlos.
   */
  async generar(
    p: PersonalObra,
    prep: PreparacionDoc,
    extra: Record<string, string>,
    guardarEnFicha: boolean,
    usuarioId: string | null,
  ): Promise<{ doc: PersonalDocumento; bytes: Uint8Array }> {
    const valores = { ...prep.auto, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v.trim())) };
    const { data: blob, error: dlErr } = await this.client.storage.from('plantillas-docx').download(prep.plantilla.docx_path!);
    if (dlErr || !blob) {
      // El bucket `plantillas-docx` solo lo leen admin/legal/plantillas (igual que en la web): un ingeniero de obra
      // sin esos módulos recibe un rechazo de permiso → se le dice qué hacer, no un error genérico.
      const sinPermiso = /not.?found|row-level|unauthorized|forbidden|permission|(400|401|403|404)/i.test(`${dlErr?.message ?? ''} ${(dlErr as { statusCode?: string } | null)?.statusCode ?? ''}`);
      throw new Error(
        sinPermiso
          ? this.i18n.t('No tienes permiso para leer las plantillas legales. Pide que lo genere Legal o Recursos Humanos desde la computadora.')
          : this.i18n.t('No se pudo leer la plantilla Word.'),
      );
    }
    const bytes = await llenarDocx(await blob.arrayBuffer(), valoresParaHuecos(prep.huecos, valores));

    const categoria = prep.plantilla.categoria as PersonalDocCategoria;
    const path = `${p.proyecto_id}/${p.id}/legal/${categoria}-${Date.now()}.docx`;
    const { error: upErr } = await this.client.storage
      .from(BUCKET)
      .upload(path, new Blob([bytes as BlobPart], { type: MIME_DOCX }), { contentType: MIME_DOCX });
    if (upErr) throw new Error(upErr.message);

    if (guardarEnFicha) {
      const patch: Partial<PersonalObra> = {};
      for (const [clave, campo] of Object.entries(CLAVES_DE_FICHA)) {
        const v = extra[clave]?.trim();
        if (!v) continue;
        if (campo === 'tarifa_hora') patch.tarifa_hora = Number(v.replace(/,/g, '')) || null;
        else patch.domicilio = v;
      }
      if (Object.keys(patch).length) await this.personal.enqueueEditar(p.id, patch);
    }

    const { data, error } = await this.client
      .from('personal_documentos')
      .insert({
        personal_id: p.id,
        plantilla_id: prep.plantilla.id,
        plantilla_version: prep.plantilla.version ?? 1,
        categoria,
        estado: 'generado',
        valores,
        docx_path: path,
        generado_por: usuarioId,
        es_prueba: !!p.es_prueba,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    this.catalog.invalidate(`personal_docs_${p.id}`);
    return { doc: data as PersonalDocumento, bytes };
  }

  /** Baja el archivo del bucket (Word generado o copia firmada) como Blob. */
  async descargar(path: string): Promise<Blob> {
    const { data, error } = await this.client.storage.from(BUCKET).download(path);
    if (error || !data) throw new Error(this.i18n.t('No se pudo abrir el archivo.'));
    return data;
  }

  async marcarPorFirmar(doc: PersonalDocumento): Promise<void> {
    const { error } = await this.client.from('personal_documentos').update({ estado: 'por_firmar' }).eq('id', doc.id).eq('estado', 'generado');
    if (error) throw new Error(error.message);
    this.catalog.invalidate(`personal_docs_${doc.personal_id}`);
  }

  /** Sube la copia firmada (foto o PDF) por el outbox → `firmado` (funciona sin señal). */
  async enqueueFirmado(doc: PersonalDocumento, p: PersonalObra, archivo: Blob, ext: string, usuarioId: string | null): Promise<void> {
    const capturado_en = new Date().toISOString();
    await this.sync.enqueue({
      id: crypto.randomUUID(),
      tipo_op: 'personal_doc_firmado',
      capturado_en,
      payload: { doc_id: doc.id, personal_id: p.id, usuario_id: usuarioId, capturado_en },
      fotos: [
        {
          id: crypto.randomUUID(),
          bucket: BUCKET,
          path: `${p.proyecto_id}/${p.id}/legal/firmado-${doc.id}.${ext}`,
          slot: 'firmado',
          blob: archivo,
        },
      ],
      resumen: { tipo: 'personal_doc_firmado', personal_id: p.id, documento: doc.categoria, capturado_en },
    });
  }

  // ── Aseguramiento (solo lo del ingeniero; la bandeja completa es de RRHH en la web) ──

  async solicitarAseguramiento(personalId: string, tipo: 'alta' | 'baja' = 'alta'): Promise<string> {
    const { data, error } = await this.client.rpc('aseguramiento_solicitar', { p_personal: personalId, p_tipo: tipo });
    if (error) throw new Error(error.message);
    this.catalog.invalidate(`personal_aseg_${personalId}`);
    return data as string;
  }

  /** Solicitudes de esa persona (la RLS deja ver las que pidió el usuario o si tiene `rrhh.aseguramiento`). */
  async solicitudesDe(personalId: string): Promise<SolicitudAseguramiento[]> {
    const data = await this.catalog.refresh<SolicitudAseguramiento[]>(`personal_aseg_${personalId}`, async () => {
      const { data, error } = await this.client
        .from('personal_aseguramiento_solicitudes')
        .select('id, tipo, estado, falta_texto, poliza_numero, aseguradora, vence')
        .eq('personal_id', personalId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as SolicitudAseguramiento[];
    });
    return data ?? [];
  }

  async enqueueResponder(solicitudId: string, personalId: string, respuesta: string): Promise<void> {
    await this.sync.enqueue({
      id: crypto.randomUUID(),
      tipo_op: 'aseguramiento_responder',
      payload: { id: solicitudId, respuesta },
      resumen: { tipo: 'aseguramiento_responder', personal_id: personalId },
    });
    this.catalog.invalidate(`personal_aseg_${personalId}`);
  }

  // ── Para quien tiene `rrhh.aseguramiento` (acceso rápido en la app) ──────────────────

  async bandeja(estado: string | null = null): Promise<AseguramientoFila[]> {
    const { data, error } = await this.client.rpc('aseguramiento_bandeja', { p_estado: estado, p_buscar: null });
    if (error) throw new Error(error.message);
    return (data ?? []) as AseguramientoFila[];
  }

  async actualizarAseguramiento(a: {
    id: string;
    estado: string;
    poliza?: string | null;
    aseguradora?: string | null;
    vence?: string | null;
    nota?: string | null;
  }): Promise<void> {
    const { error } = await this.client.rpc('aseguramiento_actualizar', {
      p_id: a.id,
      p_estado: a.estado,
      p_poliza: a.poliza ?? null,
      p_aseguradora: a.aseguradora ?? null,
      p_vence: a.vence ?? null,
      p_pdf_path: null,
      p_nota: a.nota ?? null,
    });
    if (error) throw new Error(error.message);
  }
}
