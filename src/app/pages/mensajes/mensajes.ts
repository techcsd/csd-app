import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { resumenInforme } from '../../core/util/informe-md.util';
import { FormsModule } from '@angular/forms';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { MensajesService, Conversacion } from '../../core/services/mensajes.service';
import { ChipBandeja, EstadoUltimo, estadoUltimo, filtrarConversaciones, obrasDe, previaConversacion, ultimoEsMio } from '../../core/services/mensajes.util';
import { InventarioService, UsuarioBusqueda } from '../../core/services/inventario.service';
import { ToastService } from '../../core/services/toast.service';
import { formatFechaHumana } from '../../core/util/fecha';
import { LiveRefreshDirective } from '../../shared/ui/live-refresh/live-refresh.directive';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { MOTION_DIRECTIVES } from '../../shared/motion';
import { UserContextService } from '../../core/services/user-context.service';
import { Icon } from '../../shared/ui/icon/icon';
import { iniciales, tonoAvatar } from '../../shared/util/avatar';
import { MiAgenteService } from '../../core/services/mi-agente.service';
import { esChat } from '../../core/producto';
import { abrirCsdChat } from '../../core/utils/abrir-csd-chat.util';
import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { abrirUrlExterna } from '../../core/utils/abrir-url.util';
import { environment } from '../../../environments/environment';

/** AJ5 — bandeja de conversaciones (mismo modelo que la web). Realtime + badges. */
@Component({
  selector: 'app-mensajes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon, Skeleton, EmptyState, LiveRefreshDirective, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './mensajes.html',
  styleUrl: './mensajes.scss',
})
export class MensajesPage implements OnDestroy {
  private mensajes = inject(MensajesService);
  private inventario = inject(InventarioService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private location = inject(Location);
  private i18n = inject(I18nService);
  private agente = inject(MiAgenteService);
  private route = inject(ActivatedRoute);
  private ctx = inject(UserContextService);

  /** EK3 — dentro de CSD Chat no hay «atrás»: la navegación es la barra de pestañas. */
  readonly enChat = esChat();
  /** EK3 — pestaña «Grupos» de CSD Chat (misma pantalla, solo conversaciones de grupo). */
  readonly soloGrupos = this.route.snapshot.data['filtro'] === 'grupo';
  /** EK3e — conversación fija «Mi agente» (id), arriba de la lista. */
  agenteId = signal<string | null>(null);

  fmt = formatFechaHumana;
  iniciales = iniciales;
  tono = tonoAvatar;
  /** EM7 — ¿el último mensaje es mío? (doble check en la lista; requiere `ultimo_autor_id` del servidor). */
  ultimoMio(c: Conversacion): boolean {
    return ultimoEsMio(c, this.ctx.profile()?.id);
  }
  /** Estado de entrega/lectura de MI último mensaje por conversación (conversacion_recibos). */
  estados = signal<Record<string, EstadoUltimo>>({});
  estadoDe(c: Conversacion): EstadoUltimo {
    return this.estados()[c.id] ?? 'enviado';
  }
  /** Vista previa: «Mensaje eliminado» si el último fue borrado. */
  previaFila(c: Conversacion): string | null {
    return previaConversacion(c, (k) => this.i18n.t(k));
  }
  /** EM13 — vista previa de la fila: un informe del agente (markdown) se resume, nunca se ve con signos crudos. */
  previa = (t: string | null | undefined): string => resumenInforme(t);

  loading = signal(true);
  refrescando = signal(false);
  conversaciones = signal<Conversacion[]>([]);
  // EM7 — lista estilo WhatsApp: buscador redondo + chips de filtro (Todos · No leídos · Grupos).
  // «Obras»: conversaciones ligadas a una obra (proyecto_id), con sub-filtro por obra.
  q = signal('');
  chip = signal<ChipBandeja>(this.route.snapshot.data['filtro'] === 'grupo' ? 'grupos' : 'todos');
  obraSel = signal<string | null>(null);
  menuAbierto = signal(false);
  obras = computed(() => obrasDe(this.conversaciones()));
  /** El chip «Obras» solo aparece si alguna conversación tiene obra. */
  chips = computed<{ id: ChipBandeja; etiqueta: string }[]>(() => {
    const l: { id: ChipBandeja; etiqueta: string }[] = [
      { id: 'todos', etiqueta: 'Todos' },
      { id: 'no_leidos', etiqueta: 'No leídos' },
      { id: 'grupos', etiqueta: 'Grupos' },
    ];
    if (this.obras().length) l.push({ id: 'obras', etiqueta: 'Obras' });
    return l;
  });
  /** «Mi agente» (tipo 'agente') primero; luego lo filtrado por chip + buscador. */
  visibles = computed(() => {
    const l = filtrarConversaciones(this.conversaciones(), {
      chip: this.chip(),
      obraId: this.obraSel(),
      q: this.q(),
      texto: (c) => `${this.nombreDe(c)} ${c.proyecto_nombre ?? ''} ${c.ultimo_deleted_at ? '' : (c.ultimo_mensaje ?? '')}`,
    });
    return [...l].sort((a, b) => Number(b.tipo === 'agente') - Number(a.tipo === 'agente'));
  });
  /** La fila fija «Mi agente» (aún sin conversación) solo se ve sin filtros que la excluyan. */
  mostrarAgenteFijo = computed(() => !!this.agenteId() && this.chip() === 'todos' && !this.q().trim());

  // Nueva conversación (búsqueda de usuario).
  nuevaAbierta = signal(false);
  modo = signal<'persona' | 'grupo'>('persona');
  busqueda = signal('');
  resultados = signal<UsuarioBusqueda[]>([]);
  buscando = signal(false);

  // AN6 — nuevo grupo (nombre + participantes multi-selección).
  grupoNombre = signal('');
  seleccionados = signal<UsuarioBusqueda[]>([]);
  creando = signal(false);

  // QA-20: canal propio de esta vista; se cierra en ngOnDestroy.
  private unsub: (() => void) | null = null;

  constructor() {
    void this.cargar();
    this.unsub = this.mensajes.suscribir(() => void this.cargar());
  }

  ngOnDestroy(): void {
    this.unsub?.();
  }

  private async cargar(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    this.refrescando.set(true);
    try {
      this.conversaciones.set(await this.mensajes.listarConversaciones());
      void this.cargarEstados();
      if (!this.soloGrupos && !this.agenteId() && !this.conversaciones().some((c) => c.tipo === 'agente')) {
        this.agenteId.set(await this.agente.conversacionMia());
      }
    } catch {
      this.toast.error(this.i18n.t('No pudimos cargar tus mensajes.'));
    } finally {
      this.loading.set(false);
      this.refrescando.set(false);
    }
  }

  /** Recibos de las conversaciones cuyo último mensaje es mío (tope 20; best-effort). */
  private async cargarEstados(): Promise<void> {
    const mias = this.conversaciones().filter((c) => this.ultimoMio(c)).slice(0, 20);
    const out: Record<string, EstadoUltimo> = {};
    await Promise.all(
      mias.map(async (c) => {
        out[c.id] = estadoUltimo(await this.mensajes.getRecibos(c.id), c.ultimo_at);
      }),
    );
    this.estados.set(out);
  }

  /** AM2 — refresco homologado (botón + pull-to-refresh + foreground). */
  refrescar(silent = false): void {
    void this.cargar(silent);
  }

  /** EK3d/F5.3 — abre CSD Chat si está instalada; si no, su página de instalación. */
  abrirCsdChat(): Promise<void> {
    return abrirCsdChat();
  }

  abrirAgente(): void {
    const id = this.agenteId();
    if (id) void this.router.navigate(['/mensajes', id]);
  }

  abrir(c: Conversacion): void {
    void this.router.navigate(['/mensajes', c.id]);
  }

  nombreDe(c: Conversacion): string {
    if (c.tipo === 'agente') return c.nombre || this.i18n.t('Mi agente');
    return c.nombre || this.i18n.t('Conversación');
  }

  // ── Nueva conversación ──────────────────────────────────────────────────────
  toggleNueva(): void {
    this.nuevaAbierta.update((v) => !v);
    this.modo.set('persona');
    this.busqueda.set('');
    this.resultados.set([]);
    this.grupoNombre.set('');
    this.seleccionados.set([]);
  }

  setModo(m: 'persona' | 'grupo'): void {
    // AS25 — "Grupo" ahora abre la pantalla completa de creación (foto, nombre,
    // descripción, integrantes con buscador) en vez del panel inline.
    if (m === 'grupo') {
      this.nuevaAbierta.set(false);
      void this.router.navigate(['/mensajes/nuevo-grupo']);
      return;
    }
    this.modo.set(m);
    this.busqueda.set('');
    this.resultados.set([]);
  }

  // ── Nuevo grupo (AN6) ─────────────────────────────────────────────────────────
  estaSeleccionado(u: UsuarioBusqueda): boolean {
    return this.seleccionados().some((s) => s.id === u.id);
  }

  toggleSeleccion(u: UsuarioBusqueda): void {
    this.seleccionados.update((l) => (l.some((s) => s.id === u.id) ? l.filter((s) => s.id !== u.id) : [...l, u]));
  }

  async crearGrupo(): Promise<void> {
    const nombre = this.grupoNombre().trim();
    if (!nombre) {
      this.toast.error(this.i18n.t('Ponle un nombre al grupo.'));
      return;
    }
    if (!this.seleccionados().length) {
      this.toast.error(this.i18n.t('Agrega al menos un participante.'));
      return;
    }
    this.creando.set(true);
    try {
      const id = await this.mensajes.crearGrupo(nombre, this.seleccionados().map((s) => s.id));
      this.nuevaAbierta.set(false);
      void this.router.navigate(['/mensajes', id]);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo crear el grupo.'));
    } finally {
      this.creando.set(false);
    }
  }

  async buscar(): Promise<void> {
    const term = this.busqueda().trim();
    if (term.length < 2) {
      this.resultados.set([]);
      return;
    }
    this.buscando.set(true);
    try {
      this.resultados.set(await this.inventario.buscarUsuarios(term));
    } catch {
      /* best-effort */
    } finally {
      this.buscando.set(false);
    }
  }

  async iniciarCon(u: UsuarioBusqueda): Promise<void> {
    try {
      const id = await this.mensajes.crearConversacionDirecta(u.id);
      this.nuevaAbierta.set(false);
      void this.router.navigate(['/mensajes', id]);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo iniciar la conversación.'));
    }
  }

  setChip(c: ChipBandeja): void {
    this.chip.set(c);
    if (c !== 'obras') this.obraSel.set(null);
  }

  setObra(id: string | null): void {
    this.obraSel.set(id);
  }

  toggleMenu(): void {
    this.menuAbierto.update((v) => !v);
  }

  desdeMenu(accion: 'refrescar' | 'grupo' | 'csdchat'): void {
    this.menuAbierto.set(false);
    if (accion === 'refrescar') this.refrescar();
    else if (accion === 'grupo') void this.router.navigate(['/mensajes/nuevo-grupo']);
    else void this.abrirCsdChat();
  }

  back(): void {
    this.location.back();
  }
}
