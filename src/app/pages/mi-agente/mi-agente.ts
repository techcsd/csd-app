import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { CalendarioService } from '../../core/services/calendario.service';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { ToggleSwitch } from '../../shared/ui/toggle-switch/toggle-switch';
import { VoiceRecorder } from '../../shared/ui/voice-recorder/voice-recorder';
import { MarkdownView } from '../../shared/ui/markdown-view/markdown-view';
import { EquipoDetalleResultado, MiAgenteService } from '../../core/services/mi-agente.service';
import { CompaService } from '../../core/services/compa.service';
import { NetworkService } from '../../core/services/network.service';
import { ToastService } from '../../core/services/toast.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { formatFecha, formatFechaHumana, formatFechaRelativa } from '../../core/util/fecha';
import { esChat } from '../../core/producto';
import { rutaPendienteDeWeb } from '../../core/util/ruta-pendiente.util';
import { RutaPendienteService } from '../../core/services/ruta-pendiente.service';
import { abrirUrlExterna } from '../../core/utils/abrir-url.util';
import { environment } from '../../../environments/environment';
import { OficinaAgente, BurbujaOficina } from './oficina/oficina-agente';
import { BottomSheet } from '../../shared/ui/bottom-sheet/bottom-sheet';
import { agruparEntregas, AgenteAjustes, AgenteInforme, AgentePanel, AgenteRecordatorio, AgenteSolicitud, MiEquipo, AgenteMiembroEquipo, EquipoEntrega } from '../../core/models/mi-agente.model';
import { MensajesService } from '../../core/services/mensajes.service';

type Pestana = 'agente' | 'equipo';

/**
 * EK1/EK4 — «Mi agente»: lo que mi agente personal tiene para mí hoy. Una sola llamada
 * (`agente_mi_panel`) pinta todo; las escrituras van por outbox (funcionan sin señal).
 * Contrato aún sin desplegar en el servidor → pantalla «Mi agente se está preparando»
 * (nunca un falso «no tienes nada»).
 */
@Component({
  selector: 'app-mi-agente',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon, Skeleton, EmptyState, ToggleSwitch, VoiceRecorder, MarkdownView, TranslatePipe, BottomSheet, OficinaAgente],
  templateUrl: './mi-agente.html',
  styleUrl: './mi-agente.scss',
})
export class MiAgentePage implements OnInit {
  private svc = inject(MiAgenteService);
  private mensajes = inject(MensajesService);
  private calendario = inject(CalendarioService);
  private compa = inject(CompaService);
  private red = inject(NetworkService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private location = inject(Location);
  private i18n = inject(I18nService);
  private pendiente = inject(RutaPendienteService);

  fmt = formatFechaHumana;
  /** EN3 — fecha/hora y, si trae hora, hace cuánto. */
  cuando(limite: string | null): string {
    if (!limite?.includes('T')) return formatFecha(limite);
    const fecha = formatFechaHumana(limite);
    const hace = formatFechaRelativa(limite);
    return hace === fecha ? fecha : `${fecha} (${hace})`; // pasados 3 días la relativa ya es la fecha
  }
  readonly enChat = esChat();

  // Emojis del EmptyState (componente compartido): viven en TS, no en la plantilla (guard AW12).
  readonly iconoPreparando = '🛠️';
  readonly iconoSinRed = '📡';

  loading = signal(true);
  panel = signal<AgentePanel | null>(null);
  noDisponible = signal(false);
  fallo = signal(false);
  desdeCache = signal(false);
  pestana = signal<Pestana>('agente');
  equipo = signal<MiEquipo | null>(null);
  /** Jefe = `agente_mi_equipo()` devuelve gente (el panel no trae ese dato). */
  esJefe = computed(() => (this.equipo()?.miembros.length ?? 0) > 0);

  frase = signal('');
  enviando = signal(false);
  transcribiendo = signal(false);
  respuestaAgente = signal<string | null>(null);
  informeAbierto = signal<AgenteInforme | null>(null);
  respondiendo = signal<string | null>(null);
  textoRespuesta = signal('');
  ajustesAbiertos = signal(false);
  /** EM2 — «Lista · Oficina» (la oficina es una ilustración SVG cargada bajo demanda). */
  vista = signal<'lista' | 'oficina'>('lista');
  burbujaAbierta = signal<string | null>(null);
  grupos = computed(() => agruparEntregas(this.panel()?.entregables ?? []));
  burbujas = computed<BurbujaOficina[]>(() => {
    const p = this.panel();
    if (!p) return [];
    return [
      { clave: 'atrasadas', titulo: 'Atrasadas', cuantos: this.atrasadas(), urgente: true },
      { clave: 'entregas', titulo: 'Por entregar', cuantos: this.porEntregar().length - this.atrasadas(), urgente: false },
      { clave: 'recordatorios', titulo: 'Recordatorios', cuantos: this.recordatoriosActivos().length, urgente: false },
      { clave: 'preguntas', titulo: 'Preguntas', cuantos: p.solicitudes.filter((s) => s.estado === 'abierta' && s.direccion === 'entrante').length, urgente: true },
      // EO1 — solo jefes con gente atrasada.
      ...(this.equipoAtrasado().length ? [{ clave: 'equipo', titulo: 'Tu equipo', cuantos: this.equipoAtrasado().length, urgente: true }] : []),
    ];
  });
  private equipoAtrasado = computed(() => this.equipo()?.miembros.filter((m) => m.atrasadas > 0) ?? []);
  mensajeRecordatorio = signal('');

  elegirBurbuja(clave: string): void {
    if (clave !== 'equipo') return this.burbujaAbierta.set(clave);
    const atrasados = this.equipoAtrasado();
    if (atrasados.length === 1) void this.abrirMiembro(atrasados[0]);
    else this.setPestana('equipo');
  }

  /** Contenido de la hoja de la burbuja elegida. */
  detalleBurbuja = computed<{ texto: string; ruta: string | null }[]>(() => {
    const p = this.panel();
    const k = this.burbujaAbierta();
    if (!p || !k) return [];
    if (k === 'atrasadas') return this.grupos().filter((g) => g.atrasadas > 0).map((g) => ({ texto: g.nombre, ruta: g.ruta }));
    if (k === 'entregas') return this.grupos().filter((g) => g.pendientes > g.atrasadas).map((g) => ({ texto: g.nombre, ruta: g.ruta }));
    if (k === 'recordatorios') return this.recordatoriosActivos().map((r) => ({ texto: r.texto, ruta: null }));
    return p.solicitudes.filter((s) => s.estado === 'abierta' && s.direccion === 'entrante').map((s) => ({ texto: `${s.de_nombre ?? ''}: ${s.pregunta}`, ruta: null }));
  });

  online = this.red.online;

  atrasadas = computed(() => this.panel()?.entregables.filter((e) => e.estado === 'atrasado').length ?? 0);
  porEntregar = computed(() => this.panel()?.entregables.filter((e) => e.estado === 'pendiente' || e.estado === 'atrasado') ?? []);
  recordatoriosActivos = computed(() => this.panel()?.recordatorios.filter((r) => r.estado === 'pendiente' || r.estado === 'pospuesto') ?? []);
  contadores = computed(() => {
    const p = this.panel();
    if (!p) return [];
    return [
      { n: this.recordatoriosActivos().length, t: 'Recordatorios' },
      { n: this.porEntregar().length, t: 'Por entregar' },
      { n: p.para_ok.length, t: 'Para tu OK' },
      { n: p.solicitudes.filter((s) => s.estado === 'abierta').length, t: 'Preguntas' },
    ];
  });

  ngOnInit(): void {
    void this.cargar();
  }

  async cargar(): Promise<void> {
    this.loading.set(true);
    const r = await this.svc.panel();
    this.noDisponible.set(r.noDisponible);
    this.fallo.set(r.failed);
    this.desdeCache.set(r.fromCache);
    this.panel.set(r.panel);
    this.loading.set(false);
    if (r.panel) {
      void this.svc.equipo().then((e) => this.equipo.set(e));
      void this.cargarHoy();
    }
  }

  /** «Hoy» = lo que queda del día en el calendario (Google + SGC + Mi agente). */
  private async cargarHoy(): Promise<void> {
    const desde = new Date();
    const hasta = new Date();
    hasta.setHours(23, 59, 59, 999);
    const r = await this.calendario.eventos(desde, hasta);
    const hoy = r.eventos.map((e) => ({ id: e.id, titulo: e.titulo, inicio: e.inicio, capa: e.capa, ruta: e.ruta }));
    this.panel.update((p) => (p ? { ...p, hoy } : p));
  }

  setPestana(p: Pestana): void {
    this.pestana.set(p);
  }

  back(): void {
    this.location.back();
  }

  // ── Mi equipo: detalle por persona (EN3) ───────────────────────────────────────
  miembro = signal<AgenteMiembroEquipo | null>(null);
  detalleEquipo = signal<EquipoDetalleResultado | null>(null);
  recordado = signal(false);
  gruposEquipo = computed(() => {
    const d = this.detalleEquipo()?.detalle;
    if (!d) return [];
    return [
      { titulo: 'Atrasadas', filas: d.atrasadas },
      { titulo: 'Para hoy', filas: d.hoy },
    ].filter((g) => g.filas.length);
  });

  async abrirMiembro(m: AgenteMiembroEquipo): Promise<void> {
    this.miembro.set(m);
    this.recordado.set(this.svc.yaRecordado(m.usuario_id));
    this.detalleEquipo.set(null);
    const r = await this.svc.equipoDetalle(m.usuario_id);
    if (this.miembro()?.usuario_id !== m.usuario_id) return;
    this.detalleEquipo.set(r);
    if (r.detalle?.recordadoHoy) this.recordado.set(true);
    const d = r.detalle;
    const filas: EquipoEntrega[] = d ? (d.atrasadas.length ? d.atrasadas : d.hoy) : [];
    const lista = [...new Set(filas.map((f) => f.nombre))].join(', ');
    this.mensajeRecordatorio.set(lista ? `Tienes pendiente: ${lista}. ¿Cuándo lo entregas?` : '');
  }

  cerrarMiembro(): void {
    this.miembro.set(null);
  }

  async recordarle(): Promise<void> {
    const m = this.miembro();
    const texto = this.mensajeRecordatorio().trim();
    if (!m || !texto || this.recordado()) return;
    this.recordado.set(true);
    await this.svc.recordarle(m.usuario_id, texto);
    this.toast.success(this.i18n.t('Listo, le llegará tu recordatorio.'));
  }

  async escribirle(): Promise<void> {
    const m = this.miembro();
    if (!m) return;
    try {
      const id = await this.mensajes.crearConversacionDirecta(m.usuario_id);
      this.cerrarMiembro();
      void this.router.navigate(['/mensajes', id]);
    } catch {
      this.toast.error(this.i18n.t('No pude abrir el chat. Revisa tu conexión.'));
    }
  }

  // ── Barra «Recuérdame… / Pregúntale a…» ────────────────────────────────────────
  async enviarFrase(): Promise<void> {
    const t = this.frase().trim();
    if (!t || this.enviando()) return;
    this.enviando.set(true);
    try {
      const r = await this.svc.frase(t);
      this.frase.set('');
      if (r.tipo === 'recordatorio') {
        this.toast.success(this.i18n.t('Listo, te lo recuerdo.'));
        this.panel.update((p) => (p ? { ...p, recordatorios: [r.recordatorio, ...p.recordatorios] } : p));
      } else if (r.tipo === 'compa') {
        this.respuestaAgente.set(r.respuesta);
        void this.cargar();
      } else {
        this.toast.success(this.i18n.t('Guardado. Lo enviaré cuando vuelva la señal.'));
      }
    } catch {
      this.toast.error(this.i18n.t('No pude guardar eso. Intenta de nuevo.'));
    } finally {
      this.enviando.set(false);
    }
  }

  async onVoz(blob: Blob | null): Promise<void> {
    if (!blob) return;
    this.transcribiendo.set(true);
    try {
      const r = await this.compa.transcribir(blob);
      if (r.ok) this.frase.set(r.texto);
      else this.toast.error(this.i18n.t('No pude entender el audio. Escríbelo o intenta de nuevo.'));
    } finally {
      this.transcribiendo.set(false);
    }
  }

  // ── Recordatorios ─────────────────────────────────────────────────────────────────
  async hecho(r: AgenteRecordatorio): Promise<void> {
    await this.svc.marcarHecho(r.id);
    this.panel.update((p) => (p ? { ...p, recordatorios: p.recordatorios.map((x) => (x.id === r.id ? { ...x, estado: 'hecho' } : x)) } : p));
  }

  async posponer(r: AgenteRecordatorio, minutos: number): Promise<void> {
    await this.svc.posponer(r.id, minutos, r.texto);
    const cuando = new Date(Date.now() + minutos * 60_000).toISOString();
    this.panel.update((p) => (p ? { ...p, recordatorios: p.recordatorios.map((x) => (x.id === r.id ? { ...x, cuando, estado: 'pospuesto' } : x)) } : p));
  }

  async ahoraHecha(): Promise<void> {
    const a = this.panel()?.ahora;
    if (a?.recordatorio_id) {
      const r = this.panel()?.recordatorios.find((x) => x.id === a.recordatorio_id);
      if (r) await this.hecho(r);
    }
  }

  async ahoraEnUnaHora(): Promise<void> {
    const a = this.panel()?.ahora;
    if (a?.recordatorio_id) {
      const r = this.panel()?.recordatorios.find((x) => x.id === a.recordatorio_id);
      if (r) await this.posponer(r, 60);
    }
  }

  // ── Entregables ──────────────────────────────────────────────────────────────────
  async entregue(id: string, ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    await this.svc.entregaManual(id, file);
    input.value = '';
    this.panel.update((p) =>
      p ? { ...p, entregables: p.entregables.map((e) => (e.id === id ? { ...e, estado: 'entregado', entregado_at: new Date().toISOString() } : e)) } : p,
    );
    this.toast.success(this.i18n.t('Anotado. Gracias.'));
  }

  async entregueSinArchivo(id: string): Promise<void> {
    await this.svc.entregaManual(id);
    this.panel.update((p) =>
      p ? { ...p, entregables: p.entregables.map((e) => (e.id === id ? { ...e, estado: 'entregado', entregado_at: new Date().toISOString() } : e)) } : p,
    );
    this.toast.success(this.i18n.t('Anotado. Gracias.'));
  }

  // ── Conversaciones entre agentes ──────────────────────────────────────────────────
  abrirRespuesta(s: AgenteSolicitud): void {
    this.respondiendo.set(this.respondiendo() === s.id ? null : s.id);
    this.textoRespuesta.set('');
  }

  async enviarRespuesta(s: AgenteSolicitud): Promise<void> {
    const t = this.textoRespuesta().trim();
    if (!t) return;
    await this.svc.responderSolicitud(s.id, t);
    this.respondiendo.set(null);
    this.panel.update((p) => (p ? { ...p, solicitudes: p.solicitudes.map((x) => (x.id === s.id ? { ...x, estado: 'respondida', respuesta: t } : x)) } : p));
    this.toast.success(this.i18n.t('Respuesta enviada.'));
  }

  // ── Reportes ─────────────────────────────────────────────────────────────────────
  abrirInforme(i: AgenteInforme): void {
    this.informeAbierto.set(i);
    // El panel no trae el texto: se lee la fila aparte.
    if (!i.contenido_md) {
      void this.svc.contenidoInforme(i.id).then((md) => {
        if (md != null && this.informeAbierto()?.id === i.id) this.informeAbierto.set({ ...i, contenido_md: md });
      });
    }
  }

  cerrarInforme(): void {
    this.informeAbierto.set(null);
  }

  async compartirPdf(i: AgenteInforme): Promise<void> {
    if (!i.pdf_path) return;
    const ok = await this.svc.compartirInformePdf(i.id, this.tituloInforme(i));
    if (!ok) this.toast.error(this.i18n.t('No pude abrir el PDF. Revisa tu conexión.'));
  }

  tituloInforme(i: AgenteInforme): string {
    const base: Record<string, string> = { dia: 'Resumen del día', semana: 'Mi semana', equipo: 'Mi equipo', manana: 'Resumen de la mañana' };
    return this.i18n.t(base[i.tipo] ?? 'Reporte');
  }

  // ── Ajustes ──────────────────────────────────────────────────────────────────────
  async guardar(parcial: Partial<AgenteAjustes>): Promise<void> {
    const p = this.panel();
    if (!p) return;
    const previo = p.ajustes;
    this.panel.set({ ...p, ajustes: { ...previo, ...parcial } });
    const ok = await this.svc.guardarAjustes(parcial);
    if (!ok) {
      this.panel.set({ ...p, ajustes: previo });
      this.toast.error(this.i18n.t('No pude guardar el ajuste. Intenta con señal.'));
    }
  }

  /** EM11.6 — «Ir al pendiente»: la ruta del servidor es web; se traduce a la pantalla de la app (o se abre en la web con aviso). */
  irPendiente(rutaWeb: string | null): void {
    const r = rutaPendienteDeWeb(rutaWeb);
    if (r.ruta) void this.pendiente.abrirApp(r.ruta);
    else if (r.soloWeb && rutaWeb) {
      this.toast.show(this.i18n.t('Esta pantalla solo está en la web: la abro allá.'), 'info');
      void abrirUrlExterna(`${environment.webUrl}${rutaWeb}`);
    }
  }

  irRuta(ruta: string | null): void {
    if (ruta) void this.router.navigateByUrl(ruta);
  }

  abrirChatAgente(): void {
    void this.svc.conversacionMia().then((id) => {
      if (id) void this.router.navigate(['/mensajes', id]);
      else this.toast.error(this.i18n.t('La conversación con tu agente aún no está disponible.'));
    });
  }

  irCalendario(): void {
    void this.router.navigate(['/calendario']);
  }
}
