import { inject, Injectable, signal } from '@angular/core';
import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { db } from '../db/app-db';
import { SupabaseService } from './supabase.service';
import { I18nService } from '../i18n/i18n.service';
import { PermanentSyncError, SyncService, throwSyncError } from '../sync/sync.service';
import { CODIGOS_EDGE_PERMANENTES, leerErrorEdge } from '../util/error-edge.util';
import { NetworkService } from './network.service';
import { DeepLinkService } from './deep-link.service';
import {
  GrabacionLocal,
  GrabacionServidor,
  LIMITE_SEG,
  MarcadorTipo,
  NuevaGrabacion,
  ParteGrabacion,
} from '../models/grabacion-reunion.model';
import {
  agregarParte,
  estadoLimite,
  marcarSubida,
  nuevoMarcador,
  pendientesDeSubir,
  resumenSubida,
  rutaParte,
  sumaSegundos,
} from '../util/grabacion-reunion.util';

const BUCKET = 'reuniones-audio';
const PART_MS = 5 * 60 * 1000;

// ── Puente al plugin nativo (Android, servicio en primer plano) ───────────────────────────────────
interface NativoPendiente {
  grabacionId: string;
  estado: string;
  segundos: number;
  inicio: number;
  partes: { orden: number; path: string; segundos: number }[];
}
interface MeetingRecorderPlugin {
  ensurePermissions(): Promise<{ microphone: boolean; notifications: boolean }>;
  start(o: { grabacionId: string }): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<{ estado: 'idle' | 'grabando' | 'pausada'; grabacionId: string | null; orden: number; segundos: number; nivel: number }>;
  pending(): Promise<{ grabaciones: NativoPendiente[] }>;
  discard(o: { grabacionId: string }): Promise<void>;
  addListener(ev: 'parte', fn: (e: { grabacionId: string; orden: number; path: string; segundos: number }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'estado', fn: (e: { estado: string; error?: string }) => void): Promise<PluginListenerHandle>;
}
const MeetingRecorder = registerPlugin<MeetingRecorderPlugin>('MeetingRecorder');

/** Error legible para el usuario (se muestra tal cual en un toast). */
export class GrabacionError extends Error {
  constructor(
    message: string,
    readonly codigo: 'permiso' | 'sin_soporte' | 'servidor' | 'otro' = 'otro',
  ) {
    super(message);
    this.name = 'GrabacionError';
  }
}

/**
 * EJ4 (app) — Grabadora de reuniones presenciales.
 *  · Android: plugin nativo con servicio en primer plano (sigue con la pantalla apagada); trozos de 5 min en
 *    `files/reuniones/<id>/<orden>.m4a`.
 *  · iPhone/PWA: MediaRecorder + pantalla encendida (Wake Lock); trozos guardados en IndexedDB.
 * Los trozos se suben a `reuniones-audio` apenas hay señal (progresivo, best-effort) y, al TERMINAR, una op del
 * outbox (`reunion_grabacion_subir`) completa lo que falte, cierra la grabación y pide el procesamiento con IA.
 * Todo es idempotente: reintentar no duplica nada.
 */
@Injectable({ providedIn: 'root' })
export class GrabacionReunionService {
  private supabase = inject(SupabaseService);
  private sync = inject(SyncService);
  private network = inject(NetworkService);
  private i18n = inject(I18nService);

  readonly nativo = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  /** La grabación en curso (o recién terminada, mientras la pantalla la muestra). */
  activa = signal<GrabacionLocal | null>(null);
  estado = signal<'idle' | 'grabando' | 'pausada'>('idle');
  segundos = signal(0);
  nivel = signal(0);
  /** Avisos de la última orden (error del micrófono, límite…): la pantalla los muestra. */
  aviso = signal<string | null>(null);

  private poll: ReturnType<typeof setInterval> | null = null;
  private cola: Promise<void> = Promise.resolve();
  private limiteTerminado = false;
  private deepLink = inject(DeepLinkService);
  private restauracion: Promise<void> = Promise.resolve();
  /** EO5 — se volvió del PIN con la grabación en curso: la pantalla lo avisa una vez. */
  volvioTrasBloqueo = signal(false);

  // Respaldo web
  private webStream: MediaStream | null = null;
  private webRec: MediaRecorder | null = null;
  private webMime = 'audio/webm';
  private webOrden = 0;
  private webAccumMs = 0;
  private webSegStart = 0;
  private webClosedMs = 0;
  private webTimer: ReturnType<typeof setTimeout> | null = null;
  private webTerminando = false;
  private webWake: { release: () => Promise<void> } | null = null;
  private webAnalyser: AnalyserNode | null = null;
  private webCtx: AudioContext | null = null;

  constructor() {
    this.registrarHandler();
    if (this.nativo) void this.conectarNativo();
    this.restauracion = this.restaurar().catch(() => undefined);
    this.deepLink.registrarPrioritario(async () => {
      await this.restauracion;
      if (!this.enCurso()) return null;
      this.volvioTrasBloqueo.set(true);
      return '/reuniones/grabar';
    });
    // «Acta lista»: se revisa al abrir, al volver a primer plano y cada 30 s mientras haya algo procesando.
    void this.revisarProcesando();
    if (Capacitor.isNativePlatform()) CapApp.addListener('resume', () => void this.revisarProcesando()).catch(() => undefined);
    setInterval(() => void this.revisarProcesando(), 30_000);
  }

  /**
   * Mira en el servidor las grabaciones que se están procesando; cuando una queda lista (o falla) actualiza la fila
   * local y avisa con una notificación local (tocarla abre el acta). Best-effort, solo con señal.
   */
  async revisarProcesando(): Promise<void> {
    if (!this.network.online()) return;
    const l = await db.grabaciones_reunion.where('estado').anyOf(['subiendo', 'procesando']).toArray().catch(() => [] as GrabacionLocal[]);
    for (const r of l) {
      if (!r.grabacionIdSrv) continue;
      const st = await this.estadoServidor(r.grabacionIdSrv).catch(() => null);
      if (!st) continue;
      if (st.estado === 'lista') {
        await db.grabaciones_reunion.update(r.id, { estado: 'lista' });
        if (this.activa()?.id === r.id) this.activa.set({ ...r, estado: 'lista' });
        await this.avisarActaLista(r);
      } else if (st.estado === 'error') {
        await db.grabaciones_reunion.update(r.id, { estado: 'error', error: st.error ?? 'No se pudo procesar la grabación.' });
        if (this.activa()?.id === r.id) this.activa.set({ ...r, estado: 'error', error: st.error ?? undefined });
      } else if (st.estado === 'procesando' && r.estado !== 'procesando') {
        await db.grabaciones_reunion.update(r.id, { estado: 'procesando' });
      }
    }
  }

  private async avisarActaLista(r: GrabacionLocal): Promise<void> {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: 74000 + (Math.abs(this.hash(r.id)) % 900),
            title: 'Acta lista',
            body: 'La IA terminó el acta de tu reunión. Revísala y apruébala.',
            extra: { ruta: `/reuniones/${r.id}/acta-ia`, tipo: 'info' },
          },
        ],
      });
    } catch {
      /* sin notificaciones: el acta igual aparece en la lista */
    }
  }

  private hash(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return h;
  }

  /** Hay una grabación corriendo (o en pausa) en este momento. */
  enCurso(): boolean {
    return !!this.activa() && this.estado() !== 'idle';
  }

  // ── Permisos ──────────────────────────────────────────────────────────────────────────────

  async permisos(): Promise<boolean> {
    if (this.nativo) {
      const r = await MeetingRecorder.ensurePermissions();
      return r.microphone;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new GrabacionError('Este navegador no puede grabar audio. Abre la app instalada.', 'sin_soporte');
    }
    return true;
  }

  // ── Iniciar ────────────────────────────────────────────────────────────────────────────────

  async iniciar(n: NuevaGrabacion): Promise<GrabacionLocal> {
    if (this.activa() && ['grabando', 'pausada'].includes(this.estado())) throw new GrabacionError('Ya hay una grabación en curso.');
    if (!(await this.permisos())) {
      throw new GrabacionError('Sin permiso del micrófono no se puede grabar. Actívalo en los ajustes de la app.', 'permiso');
    }
    const rec: GrabacionLocal = {
      id: crypto.randomUUID(),
      titulo: n.titulo.trim(),
      proyectoId: n.proyectoId,
      reunionIdExistente: n.reunionIdExistente,
      participantes: n.participantes,
      avisoAt: new Date().toISOString(), // el aviso a los presentes quedó confirmado AHORA
      estado: 'grabando',
      inicio: Date.now(),
      partes: [],
      marcadores: [],
      duracionSeg: 0,
      backend: this.nativo ? 'nativo' : 'web',
    };
    // Con señal: se crea ya en el servidor (si no tiene permiso, se avisa ANTES de grabar nada).
    if (this.network.online()) {
      try {
        await this.crearServidor(rec);
      } catch (e) {
        if (this.esPermanente(e)) throw new GrabacionError(e instanceof Error ? e.message : 'No se pudo empezar la reunión.', 'servidor');
        // sin red de verdad: se graba igual y se crea al subir
      }
    }
    await db.grabaciones_reunion.put(rec);
    this.limiteTerminado = false;
    this.aviso.set(null);
    try {
      if (this.nativo) await MeetingRecorder.start({ grabacionId: rec.id });
      else await this.webIniciar(rec);
    } catch (e) {
      await db.grabaciones_reunion.delete(rec.id);
      throw new GrabacionError(e instanceof Error ? e.message : 'No se pudo abrir el micrófono.', 'permiso');
    }
    this.activa.set(rec);
    this.estado.set('grabando');
    this.segundos.set(0);
    this.arrancarSondeo();
    return rec;
  }

  // ── Controles ──────────────────────────────────────────────────────────────────────────────

  async pausar(): Promise<void> {
    if (this.estado() !== 'grabando') return;
    if (this.nativo) await MeetingRecorder.pause();
    else this.webPausar();
    this.estado.set('pausada');
    await this.actualizarActiva({ estado: 'pausada' });
  }

  async reanudar(): Promise<void> {
    if (this.estado() !== 'pausada') return;
    if (this.nativo) await MeetingRecorder.resume();
    else this.webReanudar();
    this.estado.set('grabando');
    await this.actualizarActiva({ estado: 'grabando' });
  }

  /** Marca un momento («Acuerdo», «Tarea», «Foto de pizarra») con su segundo. */
  async marcar(tipo: MarcadorTipo): Promise<void> {
    const a = this.activa();
    if (!a) return;
    const m = [...a.marcadores, nuevoMarcador(tipo, this.segundos())];
    await this.actualizarActiva({ marcadores: m });
  }

  /** Termina: detiene el audio, junta los trozos y encola la subida + el procesamiento con IA. */
  async terminar(): Promise<GrabacionLocal | null> {
    const a = this.activa();
    if (!a) return null;
    if (this.nativo) {
      await MeetingRecorder.stop().catch(() => undefined);
      await this.esperarNativoIdle();
      await this.sincronizarPartesNativas(a.id);
    } else {
      await this.webDetener();
    }
    this.detenerSondeo();
    const act = (await db.grabaciones_reunion.get(a.id)) ?? a;
    const dur = Math.max(act.duracionSeg, sumaSegundos(act.partes), this.segundos());
    return this.encolar({ ...act, duracionSeg: dur });
  }

  private async encolar(rec: GrabacionLocal): Promise<GrabacionLocal> {
    if (rec.partes.length === 0) {
      await this.descartar(rec.id);
      throw new GrabacionError('La grabación quedó vacía (menos de un segundo de audio). No se guardó nada.');
    }
    const listo: GrabacionLocal = { ...rec, estado: 'subiendo' };
    await db.grabaciones_reunion.put(listo);
    await this.sync.enqueue({
      id: crypto.randomUUID(),
      tipo_op: 'reunion_grabacion_subir',
      payload: { id: listo.id },
      resumen: { tipo: 'reunion_grabacion_subir', titulo: listo.titulo, partes: listo.partes.length, duracion: listo.duracionSeg },
    });
    this.activa.set(listo);
    this.estado.set('idle');
    void this.subirProgresivo(listo.id); // adelanta lo que se pueda mientras tanto
    return listo;
  }

  // ── Recuperación ───────────────────────────────────────────────────────────────────────────

  /** Grabaciones que quedaron a medias o sin encolar (se ofrece Continuar / Terminar y subir / Descartar). */
  async recuperables(): Promise<{ rec: GrabacionLocal; nativoActivo: boolean }[]> {
    const todas = await db.grabaciones_reunion.where('estado').anyOf(['grabando', 'pausada', 'interrumpida', 'terminada']).toArray();
    let vivoId: string | null = null;
    if (this.nativo) vivoId = (await MeetingRecorder.status().catch(() => null))?.grabacionId ?? null;
    const out: { rec: GrabacionLocal; nativoActivo: boolean }[] = [];
    for (const r of todas) {
      // La que ya está enganchada no es «recuperable»: en PWA se marcaría interrumpida mientras sigue grabando.
      if (this.enCurso() && this.activa()?.id === r.id) continue;
      const activoNativo = !!vivoId && vivoId === r.id && (await MeetingRecorder.status().catch(() => null))?.estado !== 'idle';
      if (!activoNativo && (r.estado === 'grabando' || r.estado === 'pausada')) {
        if (this.nativo) await this.sincronizarPartesNativas(r.id);
        await db.grabaciones_reunion.update(r.id, { estado: 'interrumpida' });
      }
      const fresca = (await db.grabaciones_reunion.get(r.id)) ?? r;
      out.push({ rec: fresca, nativoActivo: activoNativo });
    }
    return out;
  }

  /** Vuelve a la pantalla de una grabación que el servicio nativo sigue haciendo. */
  async continuar(id: string): Promise<void> {
    const rec = await db.grabaciones_reunion.get(id);
    if (!rec) return;
    const st = this.nativo ? await MeetingRecorder.status().catch(() => null) : null;
    if (!st || st.grabacionId !== id || st.estado === 'idle') {
      throw new GrabacionError('Esa grabación ya no está en curso. Usa «Terminar y subir».');
    }
    this.activa.set(rec);
    this.estado.set(st.estado);
    this.segundos.set(st.segundos);
    this.arrancarSondeo();
  }

  async terminarYSubir(id: string): Promise<GrabacionLocal | null> {
    const rec = await db.grabaciones_reunion.get(id);
    if (!rec) return null;
    if (this.nativo) await this.sincronizarPartesNativas(id);
    const fresca = (await db.grabaciones_reunion.get(id)) ?? rec;
    return this.encolar({ ...fresca, duracionSeg: Math.max(fresca.duracionSeg, sumaSegundos(fresca.partes)) });
  }

  async descartar(id: string): Promise<void> {
    if (this.nativo) await MeetingRecorder.discard({ grabacionId: id }).catch(() => undefined);
    await db.partes_web.where('grabacion_id').equals(id).delete();
    await db.grabaciones_reunion.delete(id);
    if (this.activa()?.id === id) this.activa.set(null);
  }

  async local(id: string): Promise<GrabacionLocal | undefined> {
    return db.grabaciones_reunion.get(id);
  }

  async estadoServidor(grabacionIdSrv: string): Promise<GrabacionServidor | null> {
    const { data, error } = await this.supabase.client
      .from('reunion_grabaciones')
      .select('id, estado, error, partes_subidas, partes_esperadas, costo_estimado')
      .eq('id', grabacionIdSrv)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as GrabacionServidor | null) ?? null;
  }

  progreso(rec: GrabacionLocal): { subidas: number; total: number; completo: boolean } {
    return resumenSubida(rec.partes);
  }

  /** MB aproximados guardados en el teléfono (solo informativo; ~0,24 MB por minuto). */
  mbEstimados(rec: GrabacionLocal): number {
    return Math.round((sumaSegundos(rec.partes) / 60) * 0.24 * 10) / 10;
  }

  // ── Sondeo de estado (cronómetro, onda, límites) ────────────────────────────────────────────────

  private arrancarSondeo(): void {
    this.detenerSondeo();
    this.poll = setInterval(() => void this.tick(), 500);
  }
  private detenerSondeo(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.nivel.set(0);
  }

  private async tick(): Promise<void> {
    if (this.nativo) {
      const st = await MeetingRecorder.status().catch(() => null);
      if (!st) return;
      this.segundos.set(st.segundos);
      this.nivel.set(st.nivel);
      if (st.estado === 'idle' && this.estado() !== 'idle') {
        // El servicio terminó por su cuenta (límite de 3 h o error): se cierra como «Terminar».
        this.estado.set('idle');
        if (!this.limiteTerminado) {
          this.limiteTerminado = true;
          this.aviso.set(this.segundos() >= LIMITE_SEG - 5 ? this.i18n.t('Se llegó al límite de 3 horas. La grabación se cerró.') : this.aviso());
        }
      } else if (st.estado !== 'idle') {
        this.estado.set(st.estado);
      }
    } else {
      const ms = this.webClosedMs + this.webAccumMs + (this.estado() === 'grabando' ? Date.now() - this.webSegStart : 0);
      this.segundos.set(Math.round(ms / 1000));
      this.nivel.set(this.webNivel());
      if (estadoLimite(this.segundos()) === 'limite' && !this.limiteTerminado) {
        this.limiteTerminado = true;
        this.aviso.set(this.i18n.t('Se llegó al límite de 3 horas. La grabación se cerró.'));
        void this.terminar().catch(() => undefined);
      }
    }
  }

  // ── Eventos nativos ──────────────────────────────────────────────────────────────────────────────

  private async conectarNativo(): Promise<void> {
    await MeetingRecorder.addListener('parte', (e) => void this.registrarParte(e.grabacionId, e.orden, e.segundos));
    await MeetingRecorder.addListener('estado', (e) => {
      if (e.error) this.aviso.set(e.error);
      if (e.estado === 'idle') this.estado.set('idle');
    });
  }

  private async registrarParte(id: string, orden: number, segundos: number): Promise<void> {
    const rec = await db.grabaciones_reunion.get(id);
    if (!rec) return;
    const partes = agregarParte(rec.partes, { orden, segundos });
    const duracionSeg = sumaSegundos(partes);
    await db.grabaciones_reunion.update(id, { partes, duracionSeg });
    if (this.activa()?.id === id) this.activa.set({ ...rec, partes, duracionSeg });
    void this.subirProgresivo(id);
  }

  /** Reconcilia con el meta.json de la carpeta nativa (trozos que se cerraron mientras la app estaba cerrada). */
  private async sincronizarPartesNativas(id: string): Promise<void> {
    if (!this.nativo) return;
    const { grabaciones } = await MeetingRecorder.pending().catch(() => ({ grabaciones: [] as NativoPendiente[] }));
    const g = grabaciones.find((x) => x.grabacionId === id);
    if (!g) return;
    const rec = await db.grabaciones_reunion.get(id);
    if (!rec) return;
    let partes = rec.partes;
    for (const p of g.partes) partes = agregarParte(partes, { orden: p.orden, segundos: p.segundos });
    await db.grabaciones_reunion.update(id, { partes, duracionSeg: Math.max(sumaSegundos(partes), g.segundos) });
  }

  private async esperarNativoIdle(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const st = await MeetingRecorder.status().catch(() => null);
      if (!st || st.estado === 'idle') return;
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  private async actualizarActiva(cambios: Partial<GrabacionLocal>): Promise<void> {
    const a = this.activa();
    if (!a) return;
    const nuevo = { ...a, ...cambios };
    this.activa.set(nuevo);
    await db.grabaciones_reunion.update(a.id, cambios);
  }

  private async restaurar(): Promise<void> {
    if (!this.nativo) return;
    const st = await MeetingRecorder.status().catch(() => null);
    if (st && st.grabacionId && st.estado !== 'idle') {
      const rec = await db.grabaciones_reunion.get(st.grabacionId);
      if (rec) {
        this.activa.set(rec);
        this.estado.set(st.estado);
        this.segundos.set(st.segundos);
        this.arrancarSondeo();
      }
    }
  }

  // ── Servidor ────────────────────────────────────────────────────────────────────────────────────

  private esPermanente(e: unknown): boolean {
    const x = e as { code?: string; status?: number } | null;
    return /^(P0001|22|23|42)/.test(String(x?.code ?? '')) || [400, 403, 404, 409, 422].includes(Number(x?.status ?? 0));
  }

  /** `reunion_grabacion_crear` — exige el aviso a los presentes (queda registrado con su hora). */
  private async crearServidor(rec: GrabacionLocal): Promise<void> {
    if (rec.grabacionIdSrv) return;
    const { data, error } = await this.supabase.client.rpc('reunion_grabacion_crear', {
      p_reunion_id: rec.reunionIdExistente,
      p_titulo: rec.titulo || null,
      p_proyecto_id: rec.proyectoId,
      p_participantes: rec.participantes,
      p_aviso_hecho: true,
      p_origen: 'app',
    });
    if (error) throw error;
    const r = data as { grabacion_id: string; reunion_id: string };
    rec.grabacionIdSrv = r.grabacion_id;
    rec.reunionIdSrv = r.reunion_id;
    if (await db.grabaciones_reunion.get(rec.id)) {
      await db.grabaciones_reunion.update(rec.id, { grabacionIdSrv: r.grabacion_id, reunionIdSrv: r.reunion_id });
    }
  }

  /** Lee el audio de un trozo (carpeta nativa o IndexedDB). */
  private async blobDeParte(rec: GrabacionLocal, p: ParteGrabacion): Promise<{ blob: Blob; ext: string }> {
    if (rec.backend === 'nativo') {
      const path = `reuniones/${rec.id}/${p.orden}.m4a`;
      const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
      const r = await fetch(Capacitor.convertFileSrc(uri));
      if (!r.ok) throw new Error(this.i18n.t('No se pudo leer el audio guardado.'));
      return { blob: new Blob([await r.arrayBuffer()], { type: 'audio/mp4' }), ext: 'm4a' };
    }
    const row = await db.partes_web.get(`${rec.id}:${p.orden}`);
    if (!row) throw new Error(this.i18n.t('No se encontró el audio guardado.'));
    const ext = /mp4/.test(row.type) ? 'm4a' : 'webm';
    return { blob: new Blob([row.data], { type: row.type }), ext };
  }

  /** Sube UN trozo y lo registra (idempotente: upsert + `on conflict` en el servidor). */
  private async subirParte(rec: GrabacionLocal, p: ParteGrabacion): Promise<void> {
    if (!rec.grabacionIdSrv) throw new Error(this.i18n.t('La grabación aún no existe en el servidor.'));
    const { blob, ext } = await this.blobDeParte(rec, p);
    const path = rutaParte(rec.grabacionIdSrv, p.orden, ext);
    const up = await this.supabase.client.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: blob.type || 'audio/mp4' });
    if (up.error) throwSyncError(up.error);
    const { error } = await this.supabase.client.rpc('reunion_grabacion_parte', {
      p_grabacion: rec.grabacionIdSrv,
      p_orden: p.orden,
      p_path: path,
      p_segundos: p.segundos,
    });
    if (error) throwSyncError(error);
    const fresca = await db.grabaciones_reunion.get(rec.id);
    if (fresca) await db.grabaciones_reunion.update(rec.id, { partes: marcarSubida(fresca.partes, p.orden) });
    if (this.activa()?.id === rec.id) this.activa.set({ ...(await db.grabaciones_reunion.get(rec.id))! });
  }

  /** Mientras se graba (o recién terminada): sube lo que haya, sin molestar. Si falla, la op del outbox lo hará. */
  private subirProgresivo(id: string): Promise<void> {
    this.cola = this.cola.then(async () => {
      if (!this.network.online()) return;
      try {
        let rec = await db.grabaciones_reunion.get(id);
        if (!rec) return;
        if (!rec.grabacionIdSrv) {
          await this.crearServidor(rec);
          rec = (await db.grabaciones_reunion.get(id)) ?? rec;
        }
        for (const p of pendientesDeSubir(rec.partes)) {
          await this.subirParte(rec, p);
          rec = (await db.grabaciones_reunion.get(id)) ?? rec;
        }
      } catch {
        /* best-effort: la op `reunion_grabacion_subir` reintenta con backoff */
      }
    });
    return this.cola;
  }

  /** Handler del outbox: crea (si falta) → sube lo pendiente → cierra → pide el procesamiento con IA. */
  private registrarHandler(): void {
    this.sync.register('reunion_grabacion_subir', async (payload) => {
      const id = String(payload['id']);
      let rec = await db.grabaciones_reunion.get(id);
      if (!rec) return; // se descartó a mano: nada que hacer
      if (!rec.grabacionIdSrv) {
        try {
          await this.crearServidor(rec);
        } catch (e) {
          throwSyncError(e);
        }
        rec = (await db.grabaciones_reunion.get(id)) ?? rec;
      }
      for (const p of pendientesDeSubir(rec.partes)) {
        await this.subirParte(rec, p);
        rec = (await db.grabaciones_reunion.get(id)) ?? rec;
      }
      const fin = await this.supabase.client.rpc('reunion_grabacion_finalizar', {
        p_grabacion: rec.grabacionIdSrv,
        p_partes_esperadas: rec.partes.length,
        p_duracion_seg: rec.duracionSeg,
        p_marcadores: rec.marcadores,
      });
      if (fin.error) throwSyncError(fin.error);
      await db.grabaciones_reunion.update(id, { estado: 'procesando' });
      if (this.activa()?.id === id) this.activa.set({ ...rec, estado: 'procesando' });
      // La edge puede tardar minutos: si la llamada se corta pero el servidor ya la tomó, no se repite.
      const inv = await this.supabase.client.functions.invoke('reunion-procesar', { body: { grabacion_id: rec.grabacionIdSrv } });
      if (inv.error) {
        const st = await this.estadoServidor(rec.grabacionIdSrv!).catch(() => null);
        if (!st || !['procesando', 'lista'].includes(st.estado)) {
          const ee = await leerErrorEdge(inv.error);
          if (ee.codigo && CODIGOS_EDGE_PERMANENTES.includes(ee.codigo)) {
            await db.grabaciones_reunion.update(id, { estado: 'error', error: ee.mensaje });
            if (this.activa()?.id === id) this.activa.set({ ...rec, estado: 'error', error: ee.mensaje });
            throw new PermanentSyncError(ee.mensaje, 'validacion', undefined, undefined, ee.codigo);
          }
          throw new Error(ee.mensaje); // faltan_partes u otros: se reintenta con backoff
        }
      }
      // Ya está en el servidor: se libera el espacio del teléfono.
      if (rec.backend === 'nativo') await MeetingRecorder.discard({ grabacionId: id }).catch(() => undefined);
      else await db.partes_web.where('grabacion_id').equals(id).delete();
    });
  }

  // ── Respaldo web (iPhone/PWA): MediaRecorder + pantalla encendida ───────────────────────────────

  private async webIniciar(rec: GrabacionLocal): Promise<void> {
    this.webStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const candidatos = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
    this.webMime = candidatos.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    this.webOrden = 0;
    this.webAccumMs = 0;
    this.webClosedMs = 0;
    this.webTerminando = false;
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
      this.webWake = (await nav.wakeLock?.request('screen')) ?? null;
    } catch {
      this.webWake = null; // sin Wake Lock: la pantalla puede apagarse (se avisa en la pantalla)
    }
    try {
      const Ctx = (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
      if (Ctx) {
        this.webCtx = new Ctx();
        this.webAnalyser = this.webCtx.createAnalyser();
        this.webAnalyser.fftSize = 256;
        this.webCtx.createMediaStreamSource(this.webStream).connect(this.webAnalyser);
      }
    } catch {
      this.webAnalyser = null;
    }
    this.webComenzarParte(rec.id, 0);
  }

  private webComenzarParte(id: string, orden: number): void {
    if (!this.webStream) return;
    this.webOrden = orden;
    const chunks: BlobPart[] = [];
    const rec = new MediaRecorder(this.webStream, this.webMime ? { mimeType: this.webMime } : undefined);
    rec.ondataavailable = (e) => {
      if (e.data?.size) chunks.push(e.data);
    };
    rec.onstop = () => void this.webCerrarParte(id, orden, chunks, rec.mimeType || this.webMime || 'audio/webm');
    this.webRec = rec;
    this.webAccumMs = 0;
    this.webSegStart = Date.now();
    rec.start();
    this.webProgramar(PART_MS);
  }

  private webProgramar(ms: number): void {
    if (this.webTimer) clearTimeout(this.webTimer);
    this.webTimer = setTimeout(() => {
      if (this.webRec && this.webRec.state !== 'inactive') this.webRec.stop();
    }, ms);
  }

  private async webCerrarParte(id: string, orden: number, chunks: BlobPart[], type: string): Promise<void> {
    const segMs = this.webAccumMs + (this.estado() === 'pausada' ? 0 : Date.now() - this.webSegStart);
    const blob = new Blob(chunks, { type });
    const seg = Math.round(segMs / 1000);
    this.webClosedMs += segMs;
    if (blob.size > 512 && seg >= 1) {
      await db.partes_web.put({ id: `${id}:${orden}`, grabacion_id: id, orden, data: await blob.arrayBuffer(), type });
      await this.registrarParte(id, orden, seg);
    }
    if (!this.webTerminando && this.webStream) this.webComenzarParte(id, orden + 1);
  }

  private webPausar(): void {
    if (this.webRec?.state === 'recording') {
      this.webAccumMs += Date.now() - this.webSegStart;
      this.webRec.pause();
      if (this.webTimer) clearTimeout(this.webTimer);
    }
  }

  private webReanudar(): void {
    if (this.webRec?.state === 'paused') {
      this.webSegStart = Date.now();
      this.webRec.resume();
      this.webProgramar(Math.max(1000, PART_MS - this.webAccumMs));
    }
  }

  private async webDetener(): Promise<void> {
    this.webTerminando = true;
    if (this.webTimer) clearTimeout(this.webTimer);
    const r = this.webRec;
    if (r && r.state !== 'inactive') {
      const cerrado = new Promise<void>((res) => {
        const prev = r.onstop;
        r.onstop = (ev) => {
          (prev as ((e: Event) => unknown) | null)?.call(r, ev);
          setTimeout(res, 150);
        };
      });
      if (r.state === 'paused') r.resume();
      r.stop();
      await cerrado;
    }
    this.webStream?.getTracks().forEach((t) => t.stop());
    this.webStream = null;
    this.webRec = null;
    await this.webWake?.release().catch(() => undefined);
    this.webWake = null;
    await this.webCtx?.close().catch(() => undefined);
    this.webCtx = null;
    this.webAnalyser = null;
  }

  private webNivel(): number {
    if (!this.webAnalyser) return 0;
    const buf = new Uint8Array(this.webAnalyser.fftSize);
    this.webAnalyser.getByteTimeDomainData(buf);
    let max = 0;
    for (const v of buf) max = Math.max(max, Math.abs(v - 128));
    return Math.min(100, Math.round((max / 128) * 100 * 2));
  }
}
