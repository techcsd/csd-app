import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { esUuid } from '../../../core/util/validar';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { CollapsibleSelect } from '../../../shared/ui/collapsible-select/collapsible-select';
import { ConducesService, ConducePendienteEntrega } from '../../../core/services/conduces.service';
import { VehiculosService } from '../../../core/services/vehiculos.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { TrackingService } from '../../../core/services/tracking.service';
import { NotificacionesService } from '../../../core/services/notificaciones.service';
import { NavGuardService } from '../../../core/services/nav-guard.service';
import { ToastService } from '../../../core/services/toast.service';
import { formatFecha, formatFechaHumana } from '../../../core/util/fecha';
import { VehiculoDisponible } from '../../../core/models/transporte.model';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MOTION_DIRECTIVES } from '../../../shared/motion';
import { FiltroEstado } from '../../../shared/ui/filtro-estado/filtro-estado';
import { filtrarPorEstado, opcionesDeEstados } from '../../../core/util/filtro-estado.util';
import { traducir } from '../../../core/util/dominio-labels';

/**
 * AI2 — "Pendiente entrega": conduces emitidos que faltan por entregar al receptor.
 * Cada uno se entrega (receptor + foto + firma) o se transfiere a otro chofer (AH5).
 *
 * AL13 — refresh: la lista se re-consulta al volver a primer plano (resume nativo
 * + visibilitychange PWA), con botón "Actualizar" y pull-to-refresh. Así, cuando el
 * receptor acepta una transferencia, el emisor ve desaparecer el conduce al instante
 * (el RPC ya está anclado al portador actual; basta re-leer). AL9 — cada fila abre
 * el detalle del conduce (items/firmas/fotos/estado actual).
 */
@Component({
  selector: 'app-conduces-pendientes',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, EmptyState, CollapsibleSelect, FiltroEstado, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './conduces-pendientes.html',
  styleUrl: './conduces-pendientes.scss',
})
export class ConducesPendientesPage implements OnDestroy {
  private conduces = inject(ConducesService);
  private vehiculos = inject(VehiculosService);
  private ctx = inject(UserContextService);
  private tracking = inject(TrackingService);
  /** BV7 — solo logística/flota-elevado asigna un chofer directo a un conduce. */
  esElevado = this.ctx.esFlotaElevado;
  private notificaciones = inject(NotificacionesService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private navGuard = inject(NavGuardService);
  private i18n = inject(I18nService);

  fmtFecha = formatFecha;
  // AK7 — fecha + hora exacta de emisión (created_at), 12h homologado.
  fmtFechaHora = formatFechaHumana;

  loading = signal(true);
  refrescando = signal(false);
  pendientes = signal<ConducePendienteEntrega[]>([]);
  /** EM11.3 — filtro por estado (fase; si el servidor no la trae, el estado). Vacío = todos. */
  estadosSel = signal<string[]>([]);
  opcionesEstado = computed(() => opcionesDeEstados(this.pendientes(), (c) => c.fase ?? c.estado, (v) => this.i18n.t(traducir('conduce_fase', v))));
  visibles = computed(() => filtrarPorEstado(this.pendientes(), this.estadosSel(), (c) => c.fase ?? c.estado));

  // AL13 — pull-to-refresh (indicador visual).
  pullY = signal(0);
  private pullStartY = 0;
  private pullActive = false;

  // AH5 — transferencia inline por fila.
  choferes = signal<{ id: string; label: string }[]>([]);
  choferOptions = computed(() => this.choferes());
  transfiriendoId = signal(''); // salida_id de la fila con el picker abierto
  transferConductor = signal('');
  transferNota = signal('');
  enviandoTransfer = signal(false);
  // CM4 — ¿se puede transferir la fila abierta? (espejo de conduce_puede_transferir).
  // null = aún verificando; luego {puede, motivo}. Si !puede, se apaga el picker y se
  // muestra el motivo del servidor debajo (nunca un toast rojo tras el diálogo).
  transferGate = signal<{ puede: boolean; motivo: string | null } | null>(null);

  // BV7 — asignar chofer directo (elevado): setear conductor dispara la auto-ruta.
  asignandoId = signal(''); // salida_id de la fila con el picker de asignación abierto
  asignarConductor = signal('');
  enviandoAsignar = signal(false);

  // AM5 — iniciar ruta del conduce (+ picker de vehículo si el conduce no lo trae).
  iniciandoId = signal(''); // salida_id de la fila arrancando
  vehPickerId = signal(''); // salida_id que muestra el selector de vehículo
  vehiculoSel = signal('');
  vehiculosDisp = signal<VehiculoDisponible[]>([]);
  vehiculoOptions = computed(() =>
    this.vehiculosDisp().map((v) => ({ id: v.vehiculo_id, label: `${v.placa} · ${v.marca} ${v.modelo}` })),
  );

  private resumeHandle: PluginListenerHandle | null = null;
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') void this.load(true);
  };
  // AM4 — refetch cuando cambia el tick de avisos (una transferencia aceptada avisa
  // a AMBOS con tipo 'transporte'): así el emisor ve desaparecer el conduce y el
  // receptor verlo aparecer AL INSTANTE, sin esperar a volver a foreground.
  private ultimoTick = 0;

  constructor() {
    void this.load();
    void this.conduces.choferesParaTransferir().then((l) => this.choferes.set(l)).catch(() => {});
    void this.vehiculos.getVehiculosDisponibles().then((v) => this.vehiculosDisp.set(v)).catch(() => {});

    // AL13 — refrescar al volver a primer plano.
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('resume', () => void this.load(true)).then((h) => (this.resumeHandle = h));
    }
    document.addEventListener('visibilitychange', this.onVisible);

    // AM4 — realtime: refetch al llegar un aviso de transporte (transferencia, etc.).
    effect(() => {
      const t = this.notificaciones.tick();
      if (t === this.ultimoTick) return;
      this.ultimoTick = t;
      const tipo = this.notificaciones.lastTipo();
      if (tipo === null || tipo === 'transporte') void this.load(true);
    });
  }

  ngOnDestroy(): void {
    void this.resumeHandle?.remove();
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private async load(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    this.refrescando.set(true);
    try {
      this.pendientes.set(await this.conduces.misConducesPendientesEntrega());
    } catch {
      if (!silent) this.toast.error(this.i18n.t('No pudimos cargar los conduces pendientes.'));
    } finally {
      this.loading.set(false);
      this.refrescando.set(false);
    }
  }

  /** AL13 — botón "Actualizar". */
  refrescar(): void {
    void this.load(true);
  }

  /** AL9 — abrir el detalle del conduce (fuera de los botones de acción). DM-23 —
   *  pasa los ids de esta lista para "Anterior/Siguiente" en el detalle. */
  verDetalle(id: string): void {
    void this.router.navigate(['/transporte/conduce-detalle', id], {
      state: { ids: this.pendientes().map((p) => p.id) },
    });
  }

  /** Entregar: abre el flujo de entrega del conduce (receptor + foto + firma). */
  entregar(id: string): void {
    void this.router.navigate(['/transporte/conduces', id]);
  }

  // ── AH5 — transferir a otro chofer (inline) ────────────────────────────────
  abrirTransferir(id: string): void {
    const abriendo = this.transfiriendoId() !== id;
    this.transfiriendoId.set(abriendo ? id : '');
    this.transferConductor.set('');
    this.transferNota.set('');
    // CM4 — al abrir, verifica contra el servidor si este conduce se puede transferir
    // ahora (ya entregado = no). Mientras tanto transferGate()=null (verificando…).
    this.transferGate.set(null);
    if (abriendo) {
      void this.conduces.puedeTransferir(id).then((g) => {
        if (this.transfiriendoId() === id) this.transferGate.set(g);
      });
    }
  }

  async confirmarTransferir(id: string): Promise<void> {
    // CM4 — si el servidor ya dijo que no se puede, no intentes (el motivo ya está a la vista).
    if (this.transferGate()?.puede === false) return;
    // CK6 — guard UUID (no solo "vacío"): evita mandar "undefined"/id malformado al RPC.
    if (!esUuid(this.transferConductor())) {
      this.toast.error(this.i18n.t('Elige a quién transfieres el conduce.'));
      return;
    }
    if (this.enviandoTransfer()) return;
    this.enviandoTransfer.set(true);
    try {
      await this.conduces.ofrecerTransferencia(id, this.transferConductor(), this.transferNota().trim() || null);
      this.toast.success(this.i18n.t('Transferencia ofrecida. El chofer debe aceptarla.'));
      this.transfiriendoId.set('');
      await this.load(true);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo transferir.'));
    } finally {
      this.enviandoTransfer.set(false);
    }
  }

  // ── BV7 — asignar chofer directo (logística/flota-elevado) ──────────────────
  abrirAsignar(id: string): void {
    this.asignandoId.set(this.asignandoId() === id ? '' : id);
    this.asignarConductor.set('');
  }

  async confirmarAsignar(id: string): Promise<void> {
    // CK6 — guard UUID (no solo "vacío").
    if (!esUuid(this.asignarConductor())) {
      this.toast.error(this.i18n.t('Elige el chofer que se hará cargo.'));
      return;
    }
    if (this.enviandoAsignar()) return;
    this.enviandoAsignar.set(true);
    try {
      await this.conduces.asignarChoferConduce(id, this.asignarConductor());
      this.toast.success(this.i18n.t('Chofer asignado. Se le creó la ruta.'));
      this.asignandoId.set('');
      await this.load(true);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo asignar el chofer.'));
    } finally {
      this.enviandoAsignar.set(false);
    }
  }

  // ── AM5 — iniciar la ruta del conduce ──────────────────────────────────────
  /** ¿El conduce ya está en ruta (no ofrecer "Iniciar ruta")? */
  enRuta(c: ConducePendienteEntrega): boolean {
    return c.ruta_estado === 'en_curso';
  }

  /** Iniciar ruta: si el conduce ya trae vehículo, arranca directo; si no, pide uno. */
  iniciarRuta(c: ConducePendienteEntrega): void {
    if (c.vehiculo_id) {
      void this.ejecutarIniciarRuta(c.id, null, c.vehiculo_id);
    } else {
      // Abre el selector de vehículo inline para esta fila.
      this.vehPickerId.set(this.vehPickerId() === c.id ? '' : c.id);
      this.vehiculoSel.set('');
    }
  }

  /** Confirmar "Iniciar ruta" con el vehículo elegido (cuando el conduce no traía uno). */
  confirmarIniciarConVehiculo(c: ConducePendienteEntrega): void {
    if (!this.vehiculoSel()) {
      this.toast.error(this.i18n.t('Elige el vehículo con el que sales.'));
      return;
    }
    void this.ejecutarIniciarRuta(c.id, this.vehiculoSel(), this.vehiculoSel());
  }

  private async ejecutarIniciarRuta(salidaId: string, vehiculoId: string | null, vehiculoEfectivo: string | null): Promise<void> {
    if (this.iniciandoId()) return;
    this.iniciandoId.set(salidaId);
    try {
      const rutaId = await this.conduces.conduceIniciarRuta(salidaId, vehiculoId);
      // AT2 — asocia los puntos GPS a la ruta DESDE que arranca (antes el ruta_id
      // volvía aquí y se descartaba: en modo continuo los puntos salían con
      // ruta_id=null hasta visitar "Mis rutas" → "esta ruta no tiene puntos de GPS").
      if (rutaId) this.tracking.resumirSiRutaActiva(vehiculoEfectivo, rutaId);
      this.toast.success(this.i18n.t('Ruta iniciada. La verás en Mis rutas y en Seguimiento.'));
      this.vehPickerId.set('');
      await this.load(true);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo iniciar la ruta.'));
    } finally {
      this.iniciandoId.set('');
    }
  }

  // ── AL13 — pull-to-refresh (gesto simple: arrastrar hacia abajo estando arriba) ─
  onPullStart(ev: TouchEvent, body: HTMLElement): void {
    this.pullActive = body.scrollTop <= 0;
    this.pullStartY = ev.touches[0]?.clientY ?? 0;
  }
  onPullMove(ev: TouchEvent): void {
    if (!this.pullActive) return;
    const dy = (ev.touches[0]?.clientY ?? 0) - this.pullStartY;
    if (dy > 0) this.pullY.set(Math.min(dy * 0.5, 80));
  }
  onPullEnd(): void {
    if (this.pullY() > 60) this.refrescar();
    this.pullY.set(0);
    this.pullActive = false;
  }

  back(): void {
    this.navGuard.back('/transporte/conduces-hub'); // QA-15 — back seguro
  }
}
