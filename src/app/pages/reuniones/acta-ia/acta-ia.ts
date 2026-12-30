import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ActaIaService, ReunionActaCtx } from '../../../core/services/acta-ia.service';
import { ReunionesService } from '../../../core/services/reuniones.service';
import { GrabacionReunionService } from '../../../core/services/grabacion-reunion.service';
import { ActaIA, AcuerdoActa, GrabacionLocal, SegmentoTranscripcion } from '../../../core/models/grabacion-reunion.model';
import { fmtCosto, fmtCrono, nombreHablante, resumenSubida } from '../../../core/util/grabacion-reunion.util';

type Tab = 'resumen' | 'acuerdos' | 'texto' | 'preguntar';

/** Adónde lleva «Preparar borrador» de cada tipo de sugerencia (la pantalla existente de esa tarea; nunca crea solo). */
const RUTA_BORRADOR: Record<string, string> = {
  tarea: '/tareas',
  requisicion: '/solicitudes/pedir',
  seguimiento: '/reuniones/nueva',
  reunion: '/reuniones/nueva',
  mensaje: '/mensajes',
  bitacora: '/bitacora/parte',
};

/**
 * EJ4 (app) — Acta lista (IA): estado de la subida/procesamiento y, ya procesada, pestañas Resumen / Acuerdos /
 * Texto (transcripción, tocar un renglón reproduce ese momento) / Pregúntale. Aprobar crea las tareas de los
 * acuerdos con responsable; la IA solo propone, nada se crea sin aprobar.
 */
@Component({
  selector: 'app-acta-ia',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, Skeleton],
  templateUrl: './acta-ia.html',
  styleUrl: './acta-ia.scss',
})
export class ActaIaPage implements OnInit, OnDestroy {
  private actaSvc = inject(ActaIaService);
  private reuniones = inject(ReunionesService);
  private grab = inject(GrabacionReunionService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private ctx = inject(UserContextService);
  network = inject(NetworkService);

  readonly fmt = fmtCrono;
  readonly fmtCosto = fmtCosto;

  loading = signal(true);
  error = signal('');
  local = signal<GrabacionLocal | null>(null);
  reunionId = signal<string | null>(null);
  contexto = signal<ReunionActaCtx | null>(null);
  acta = signal<ActaIA | null>(null);
  acuerdos = signal<AcuerdoActa[]>([]);
  tab = signal<Tab>('resumen');
  busy = signal(false);
  editandoResumen = signal(false);
  resumenEdit = signal('');
  nombres = signal<Record<string, string>>({});
  pregunta = signal('');
  respuesta = signal<string | null>(null);
  /** Conversación de «Pregúntale» (se manda al servidor para que entienda el hilo). */
  historial = signal<{ pregunta: string; respuesta: string }[]>([]);
  preguntando = signal(false);
  seleccionAudio = signal<number | null>(null);
  copiado = signal(false);
  private timer: ReturnType<typeof setInterval> | null = null;

  // EO11 — volver a procesar
  reprocesando = signal(false);
  panelReprocesar = signal(false);
  modo = signal<'reanalizar' | 'retranscribir'>('reanalizar');
  terminos = signal('');
  servidorEO = signal(false);
  puedeReprocesar = computed(() => this.servidorEO() && (this.esOrganizador() || !!this.local()));

  // EO7 — ¿Quién es quién?
  voces = signal<Record<string, string>>({});
  private vocesTocadas = false;
  personasExtra = signal<{ id: string; nombre: string }[]>([]);
  resultadosPersona = signal<{ id: string; nombre: string }[]>([]);
  personas = computed(() => {
    const m = new Map<string, string>();
    for (const p of this.responsables()) m.set(p.usuario_id!, p.nombre ?? '');
    for (const p of this.personasExtra()) m.set(p.id, p.nombre);
    return [...m].map(([id, nombre]) => ({ id, nombre }));
  });

  /** Fase: subiendo / procesando / error / lista (con acta). */
  fase = computed<'subiendo' | 'procesando' | 'error' | 'lista'>(() => {
    if (this.acta()?.analisis && (this.acta()?.procesado_at || this.acta()?.resumen)) return 'lista';
    const l = this.local();
    if (l?.estado === 'error') return 'error';
    if (l?.estado === 'procesando') return 'procesando';
    if (l && (l.estado === 'subiendo' || l.estado === 'terminada')) return 'subiendo';
    return this.acta() ? 'lista' : 'procesando';
  });
  subida = computed(() => resumenSubida(this.local()?.partes ?? []));
  analisis = computed(() => this.acta()?.analisis ?? {});
  transcripcion = computed<SegmentoTranscripcion[]>(() => this.acta()?.transcripcion ?? []);
  esOrganizador = computed(() => {
    const c = this.contexto();
    return !!c && (this.ctx.esAdmin() || c.organizador_id === this.ctx.profile()?.id);
  });
  aprobada = computed(() => !!this.acta()?.aprobada_at);
  verCosto = computed(() => this.ctx.esAdmin() && this.acta()?.costo_estimado != null);
  responsables = computed(() => (this.contexto()?.participantes ?? []).filter((p) => !!p.usuario_id));
  hablantes = computed(() => {
    const et = new Set<string>();
    for (const h of this.analisis().hablantes ?? []) et.add(h.etiqueta);
    for (const t of this.transcripcion()) if (t.hablante) et.add(t.hablante);
    return [...et];
  });
  hallazgos = computed(() => {
    const a = this.analisis();
    return (a.riesgos?.length ?? 0) + (a.preguntas_abiertas?.length ?? 0) + (a.sugerencias?.length ?? 0);
  });

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    const r = await this.actaSvc.resolver(id);
    this.local.set(r.local);
    this.reunionId.set(r.reunionId);
    this.cargarNombres();
    if (this.network.online()) void this.actaSvc.servidorEO().then((v) => this.servidorEO.set(v)).catch(() => undefined);
    await this.cargar();
    this.timer = setInterval(() => void this.refrescar(), 6000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private clave(): string {
    return `acta-hablantes-${this.reunionId() ?? this.local()?.id}`;
  }
  private cargarNombres(): void {
    try {
      this.nombres.set(JSON.parse(localStorage.getItem(this.clave()) ?? '{}'));
    } catch {
      this.nombres.set({});
    }
  }

  private async cargar(): Promise<void> {
    this.loading.set(true);
    try {
      await this.refrescar();
    } finally {
      this.loading.set(false);
    }
  }

  /** Refresca la fila local, el estado del servidor y (si ya hay reunión) el acta. */
  async refrescar(): Promise<void> {
    const l = this.local();
    if (l) {
      await this.grab.revisarProcesando();
      const f = await this.actaSvc.resolver(l.id);
      this.local.set(f.local);
      if (f.reunionId && !this.reunionId()) this.reunionId.set(f.reunionId);
    }
    const rid = this.reunionId();
    if (!rid || !this.network.online()) return;
    try {
      if (!this.contexto()) {
        const c = await this.actaSvc.contexto(rid);
        this.contexto.set(c);
      }
      const a = await this.actaSvc.acta(rid);
      if (a) {
        this.acta.set(a);
        if (!this.editandoResumen()) this.resumenEdit.set(a.resumen ?? a.analisis?.resumen_corto ?? '');
        if (a.hablantes && Object.keys(a.hablantes).length) this.nombres.update((n) => ({ ...a.hablantes, ...n }));
        this.acuerdos.set(await this.actaSvc.acuerdos(rid));
        const asignados = await this.actaSvc.hablantesAsignados(rid, this.contexto()?.participantes ?? []).catch(() => ({}));
        this.nombres.update((n) => ({ ...n, ...asignados }));
        if (this.servidorEO() && !this.vocesTocadas) this.voces.set(await this.actaSvc.hablantesIds(rid));
      }
    } catch (e) {
      if (this.fase() === 'lista') this.error.set(e instanceof Error ? e.message : '');
    }
  }

  setTab(t: Tab): void {
    this.tab.set(t);
  }

  // ── Resumen ─────────────────────────────────────────────────────────────────────────────────
  editarResumen(): void {
    this.editandoResumen.set(true);
  }
  async guardarResumen(): Promise<void> {
    const rid = this.reunionId();
    if (!rid) return;
    this.busy.set(true);
    try {
      await this.actaSvc.guardarResumen(rid, this.resumenEdit());
      this.editandoResumen.set(false);
      this.toast.success(this.i18n.t('Resumen guardado.'));
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo guardar.'));
    } finally {
      this.busy.set(false);
    }
  }

  nombre(et: string): string {
    return nombreHablante(et, this.nombres());
  }
  async ponerNombre(et: string, v: string): Promise<void> {
    const n = { ...this.nombres(), [et]: v };
    this.nombres.set(n);
    try {
      localStorage.setItem(this.clave(), JSON.stringify(n));
    } catch {
      /* sin almacenamiento local */
    }
    const a = this.acta();
    if (a && this.network.online()) await this.actaSvc.guardarHablantes(a.id, n);
  }

  // ── Sugerencias → «Preparar borrador» (abre la pantalla de siempre; nunca crea solo) ────────────────
  async prepararBorrador(s: { tipo: string; titulo: string; detalle?: string }): Promise<void> {
    const texto = [s.titulo, s.detalle].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(texto);
      this.toast.success(this.i18n.t('Copiado. Pégalo en el borrador.'));
    } catch {
      /* sin portapapeles */
    }
    await this.router.navigateByUrl(RUTA_BORRADOR[s.tipo] ?? '/tareas');
  }

  // ── Acuerdos ───────────────────────────────────────────────────────────────────────────────────
  setAcuerdo(id: string, campo: 'texto' | 'responsable_id' | 'fecha', v: string): void {
    this.acuerdos.update((l) =>
      l.map((a) => {
        if (a.id !== id) return a;
        const nuevo = { ...a, [campo]: campo === 'texto' ? v : v || null };
        // Cambiado a mano: ya no se puede decir que «lo dijo él».
        if (campo === 'responsable_id' && nuevo.responsable_id !== a.responsable_id && a.responsable_estado !== undefined) nuevo.responsable_estado = null;
        return nuevo;
      }),
    );
  }
  async guardarAcuerdo(a: AcuerdoActa): Promise<void> {
    this.busy.set(true);
    try {
      await this.actaSvc.guardarAcuerdo(a);
      this.toast.success(this.i18n.t('Acuerdo guardado.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo guardar.'));
    } finally {
      this.busy.set(false);
    }
  }
  /** «Crear tarea»: solo los acuerdos con responsable generan tarea al aprobar. */
  creaTarea(a: AcuerdoActa): boolean {
    return !!a.responsable_id && !a.tarea_id;
  }
  async alternarTarea(a: AcuerdoActa, ev: Event): Promise<void> {
    const marcado = (ev.target as HTMLInputElement).checked;
    if (marcado) {
      // Sin responsable no hay tarea: se pone el primero de la lista como sugerencia editable.
      const primero = this.responsables()[0]?.usuario_id ?? null;
      this.setAcuerdo(a.id, 'responsable_id', primero ?? '');
    } else {
      this.setAcuerdo(a.id, 'responsable_id', '');
    }
    const fresco = this.acuerdos().find((x) => x.id === a.id);
    if (fresco) await this.guardarAcuerdo(fresco);
  }
  responsableNombre(id: string | null): string {
    return this.responsables().find((p) => p.usuario_id === id)?.nombre ?? '';
  }

  /** «lo dijo él» / «por confirmar»; vacío en actas viejas. */
  estadoResponsable(a: AcuerdoActa): 'dicho' | 'confirmar' | null {
    const e = a.responsable_estado !== undefined ? a.responsable_estado : this.analisis().acuerdos?.find((x) => x.texto === a.texto)?.responsable_estado;
    if (e === 'por_confirmar') return 'confirmar';
    return e === 'lo_dijo' && a.responsable_id ? 'dicho' : null;
  }

  // ── ¿Quién es quién? ───────────────────────────────────────────────────────────────────────────
  setVoz(etiqueta: string, usuarioId: string): void {
    this.vocesTocadas = true;
    this.voces.update((v) => ({ ...v, [etiqueta]: usuarioId }));
  }
  private busquedaPersona: ReturnType<typeof setTimeout> | null = null;
  buscarPersona(q: string): void {
    if (this.busquedaPersona) clearTimeout(this.busquedaPersona);
    this.busquedaPersona = setTimeout(async () => this.resultadosPersona.set(await this.reuniones.buscarUsuarios(q)), 300);
  }
  agregarPersona(p: { id: string; nombre: string }): void {
    this.personasExtra.update((l) => [...l, { id: p.id, nombre: p.nombre }]);
    this.resultadosPersona.set([]);
  }
  async guardarVoces(): Promise<void> {
    const rid = this.reunionId();
    if (!rid || this.reprocesando()) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para volver a procesar.'));
      return;
    }
    const asignaciones = Object.entries(this.voces()).flatMap(([etiqueta, usuario_id]) => (usuario_id ? [{ etiqueta, usuario_id }] : []));
    try {
      await this.actaSvc.asignarHablantes(rid, asignaciones);
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo guardar.'));
      return;
    }
    this.vocesTocadas = false;
    this.modo.set('reanalizar');
    await this.reprocesar();
  }

  // ── Volver a procesar ──────────────────────────────────────────────────────────────────────────
  async reprocesar(): Promise<void> {
    const rid = this.reunionId();
    if (!rid || this.reprocesando()) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para volver a procesar.'));
      return;
    }
    this.reprocesando.set(true);
    try {
      const terminos = this.terminos()
        .split(/[,\n]/)
        .map((t) => t.trim())
        .filter(Boolean);
      // Con el acta aprobada la pantalla ya avisó que vuelve a borrador.
      const r = await this.actaSvc.reprocesar(rid, this.modo(), terminos, this.aprobada());
      this.panelReprocesar.set(false);
      this.toast.success(this.i18n.t(r.enEspera ? 'Procesando: se completa en unos minutos.' : 'Acta rehecha.'));
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo volver a procesar.'));
    } finally {
      this.reprocesando.set(false);
    }
  }

  // ── Aprobar ────────────────────────────────────────────────────────────────────────────────────
  async aprobar(): Promise<void> {
    const rid = this.reunionId();
    if (!rid || this.busy()) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para aprobar el acta.'));
      return;
    }
    this.busy.set(true);
    try {
      const tareas = await this.actaSvc.aprobar(rid);
      this.toast.success(
        tareas > 0 ? this.i18n.t('Acta aprobada y enviada. Se crearon {n} tarea(s).', { n: tareas }) : this.i18n.t('Acta aprobada y enviada.'),
      );
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo aprobar el acta.'));
    } finally {
      this.busy.set(false);
    }
  }

  // ── Texto: tocar un renglón reproduce ese momento ─────────────────────────────────────────────────────
  private audio: HTMLAudioElement | null = null;
  async reproducir(seg: SegmentoTranscripcion): Promise<void> {
    const rid = this.reunionId();
    if (!rid) return;
    this.seleccionAudio.set(seg.segundo);
    try {
      const a = await this.actaSvc.audioEn(rid, seg.segundo);
      if (!a) {
        this.toast.error(this.i18n.t('El audio ya no está disponible (se borra a los 90 días).'));
        return;
      }
      this.audio?.pause();
      const el = new Audio(a.url);
      el.currentTime = a.offset;
      el.addEventListener('loadedmetadata', () => {
        el.currentTime = a.offset;
      });
      this.audio = el;
      await el.play();
    } catch {
      this.toast.error(this.i18n.t('No se pudo reproducir el audio.'));
    }
  }
  irA(segundo: number): void {
    this.tab.set('texto');
    const t = this.transcripcion().find((x) => x.segundo >= segundo);
    if (t) void this.reproducir(t);
  }

  // ── Pregúntale a la reunión ───────────────────────────────────────────────────────────────────────────
  coincidencias = computed(() => {
    const q = this.pregunta()
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);
    if (!q.length) return [] as SegmentoTranscripcion[];
    return this.transcripcion().filter((t) => q.some((w) => t.texto.toLowerCase().includes(w))).slice(0, 8);
  });

  async preguntar(): Promise<void> {
    const rid = this.reunionId();
    const q = this.pregunta().trim();
    if (!rid || !q || this.preguntando()) return;
    this.preguntando.set(true);
    this.respuesta.set(null);
    try {
      const r = await this.actaSvc.preguntar(rid, q, this.historial().slice(-6));
      this.respuesta.set(r);
      this.historial.update((h) => [...h, { pregunta: q, respuesta: r }]);
    } catch (e) {
      this.respuesta.set(null);
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('La IA no pudo responder. Intenta de nuevo.'));
    } finally {
      this.preguntando.set(false);
    }
  }

  back(): void {
    this.location.back();
  }
}
