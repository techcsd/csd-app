import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { MensajesService, Conversacion } from '../../core/services/mensajes.service';
import { InventarioService, UsuarioBusqueda } from '../../core/services/inventario.service';
import { ToastService } from '../../core/services/toast.service';
import { formatFechaHumana } from '../../core/util/fecha';
import { LiveRefreshDirective } from '../../shared/ui/live-refresh/live-refresh.directive';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { MOTION_DIRECTIVES } from '../../shared/motion';
import { MiAgenteService } from '../../core/services/mi-agente.service';
import { esChat, idAndroidChat, urlChat } from '../../core/producto';
import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { abrirUrlExterna } from '../../core/utils/abrir-url.util';
import { environment } from '../../../environments/environment';

/** AJ5 — bandeja de conversaciones (mismo modelo que la web). Realtime + badges. */
@Component({
  selector: 'app-mensajes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, EmptyState, LiveRefreshDirective, TranslatePipe, ...MOTION_DIRECTIVES],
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

  /** EK3 — dentro de CSD Chat no hay «atrás»: la navegación es la barra de pestañas. */
  readonly enChat = esChat();
  /** EK3 — pestaña «Grupos» de CSD Chat (misma pantalla, solo conversaciones de grupo). */
  readonly soloGrupos = this.route.snapshot.data['filtro'] === 'grupo';
  /** EK3e — conversación fija «Mi agente» (id), arriba de la lista. */
  agenteId = signal<string | null>(null);

  fmt = formatFechaHumana;

  loading = signal(true);
  refrescando = signal(false);
  conversaciones = signal<Conversacion[]>([]);
  /** «Mi agente» (tipo 'agente') primero; en la pestaña Grupos solo grupos. */
  visibles = computed(() => {
    const l = this.conversaciones();
    if (this.soloGrupos) return l.filter((c) => c.tipo === 'grupo');
    return [...l].sort((a, b) => Number(b.tipo === 'agente') - Number(a.tipo === 'agente'));
  });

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

  /** AM2 — refresco homologado (botón + pull-to-refresh + foreground). */
  refrescar(silent = false): void {
    void this.cargar(silent);
  }

  /** EK3d/F5.3 — abre CSD Chat si está instalada; si no, su página de instalación. */
  async abrirCsdChat(): Promise<void> {
    const id = idAndroidChat(environment.entorno);
    try {
      if (Capacitor.isNativePlatform() && (await AppLauncher.canOpenUrl({ url: id })).value) {
        await AppLauncher.openUrl({ url: id });
        return;
      }
    } catch {
      /* cae a la página de instalación */
    }
    await abrirUrlExterna(`${urlChat(environment.entorno)}/instalar`);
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

  back(): void {
    this.location.back();
  }
}
