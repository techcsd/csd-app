import { DocQr } from '../../../shared/ui/doc-qr/doc-qr';
import { MOTIVO_MIN, motivoFalta, motivoLongitud } from '../../../core/util/motivo';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CollapsibleSelect } from '../../../shared/ui/collapsible-select/collapsible-select';
import { QtyInput } from '../../../shared/ui/qty-input/qty-input';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { ArticuloPicker } from '../../../shared/ui/articulo-picker/articulo-picker';
import { UbicacionSelect } from '../../../shared/ui/ubicacion-select/ubicacion-select';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { SolicitudesService } from '../../../core/services/solicitudes.service';
import { ConducesService, ConduceExternoSinVincular, ConduceSueltoParaVincular } from '../../../core/services/conduces.service';
import { InventarioService } from '../../../core/services/inventario.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { NetworkService } from '../../../core/services/network.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  ArticuloCat,
  Bodega,
  CategoriaInv,
  RequisicionAvanceItem,
  RequisicionCobertura,
  RequisicionDetalle,
  RequisicionDetalleItem,
  RequisicionEdicion,
  requisicionCodigo,
  faseRequisicion,
  necesidadInfo,
  NecesidadInfo,
} from '../../../core/models/inventario.model';
import { Proyecto } from '../../../core/models/bitacora.model';
import { formatFechaMedia, fechaLocalISO } from '../../../core/util/fecha';
import { combinarUnidades } from '../../../core/util/unidades';
import { RequisicionPdfService } from '../../../core/services/requisicion-pdf.service';
import { faltanteACompraInicial, itemsConModo, modoDe, ModoRenglon, ModosPorRenglon, MSG_RENGLON_SIN_CATALOGO, renglonesSinCatalogo, resumenAprobacion, resumenModos, todoA, todoComprar } from '../../../core/util/requisicion-modo';
import { MotionService } from '../../../core/services/motion.service';
import { MOTION_DIRECTIVES } from '../../../shared/motion';
import { reservarEspacioCompa } from '../../../shared/util/compa-safe-bottom';

/** Una línea en edición (BB10). Conserva el id del renglón + si es no catalogado. */
interface EditItem {
  id: string;
  articulo_id: string | null;
  descripcion: string;
  cantidad: number;
  unidad: string;
  talla: string | null;
}

/** AS7/AS6/BC1/BC4 — Detalle completo de una requisición (destino del deep-link de
 *  la push): obra etiquetada, solicitante+rol, REQ-XXX, estado, avance de despachos,
 *  historial, y acciones por estado (editar/cancelar/aprobar/rechazar). */
@Component({
  selector: 'app-requisicion-detalle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, CollapsibleSelect, UbicacionSelect, QtyInput, ConfirmDialog, ArticuloPicker, DocQr, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './detalle.html',
  styleUrl: './detalle.scss',
})
export class RequisicionDetallePage {
  private service = inject(SolicitudesService);
  private reqPdf = inject(RequisicionPdfService);
  private conduces = inject(ConducesService);
  private inventario = inject(InventarioService);
  private ctx = inject(UserContextService);
  private net = inject(NetworkService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private motion = inject(MotionService);

  fmtFecha = formatFechaMedia;
  codigo = requisicionCodigo;

  loading = signal(true);
  req = signal<RequisicionDetalle | null>(null);
  avance = signal<RequisicionAvanceItem[]>([]);
  ediciones = signal<RequisicionEdicion[]>([]);
  error = signal(false);
  refreshing = signal(false);
  desincronizado = signal(false); // BC1 — mostrando caché offline
  fetchedAt = signal<number | null>(null);

  // AS7 — gestión (aprobar/rechazar) solo para admin/módulo inventario.
  // BV11 — 'fecha' = editar la fecha de necesidad.
  modo = signal<'none' | 'aprobar' | 'rechazar' | 'editar' | 'cancelar' | 'fecha'>('none');

  // BV11 — edición de la fecha de necesidad (offline-safe por outbox).
  fechaNecesidadEdit = signal('');
  fechaMotivo = signal('');
  readonly hoyISO = fechaLocalISO();
  // BV4 — material que cubre esta requisición (para el aprobador).
  coberturas = signal<RequisicionCobertura[]>([]);
  bodegas = signal<Bodega[]>([]);
  bodegaId = signal('');
  /** EB-09 — ubicación de origen del conduce (solo si el almacén tiene >1). */
  ubicacionId = signal<string | null>(null);
  responsable = signal('');
  observaciones = signal('');
  rechazoNota = signal('');
  // DX11 — contador del motivo (mínimo del servidor).
  readonly motivoMin = MOTIVO_MIN;
  rechazoLongitud = computed(() => motivoLongitud(this.rechazoNota()));
  motivoRechazoFalta = computed(() => motivoFalta(this.rechazoNota()));
  procesando = signal(false);
  // ED18 — "Del almacén / Comprar" por renglón. El servidor (aprobar_requisicion con `modo`, 162-F10)
  // está en dev Y en prod (verificado 1-dic-2026). Se deja como bandera por si hubiera que apagarlo.
  readonly modoComprarDisponible = true;
  modosPorRenglon = signal<ModosPorRenglon>({});
  resumenAprob = computed(() => resumenModos(this.req()?.items ?? [], this.modosPorRenglon()));
  /** Con todo en "Comprar" el almacén no hace falta (y se oculta). */
  todoCompra = computed(() => this.modoComprarDisponible && todoComprar(this.req()?.items ?? [], this.modosPorRenglon()));
  // EF4 — «Enviar a compra lo que no alcance»: null = valor por defecto (marcada solo si hay renglones en Comprar).
  private faltanteOverride = signal<boolean | null>(null);
  faltanteACompra = computed(() => this.faltanteOverride() ?? faltanteACompraInicial(this.req()?.items ?? [], this.modosPorRenglon()));
  setFaltanteACompra(v: boolean): void {
    this.faltanteOverride.set(v);
  }
  /** EF4 — renglones «Del almacén» sin artículo del catálogo (bloquean la aprobación). */
  sinCatalogo = computed(() => renglonesSinCatalogo(this.req()?.items ?? [], this.modosPorRenglon()));
  readonly msgSinCatalogo = MSG_RENGLON_SIN_CATALOGO;
  /** EF4 — «Se despacha: X · A compra: Y · Queda pendiente: Z» (null mientras no se elija almacén). */
  resumenFinal = computed(() => {
    const stock = this.stockPorArticulo();
    return resumenAprobacion(
      this.req()?.items ?? [],
      this.modosPorRenglon(),
      this.bodegaId() ? (id) => stock[id] ?? 0 : null,
      this.faltanteACompra(),
    );
  });
  modoDeRenglon = (id: string): ModoRenglon => modoDe(this.modosPorRenglon(), id);
  setModoRenglon(id: string, m: ModoRenglon): void {
    this.modosPorRenglon.update((cur) => ({ ...cur, [id]: m }));
  }
  setTodoModo(m: ModoRenglon): void {
    this.modosPorRenglon.set(todoA(this.req()?.items ?? [], m));
    if (m === 'comprar') this.ubicacionId.set(null);
  }
  // AT7 — stock por renglón del almacén elegido (para el aprobador).
  private stockPorArticulo = signal<Record<string, number>>({});

  // BB10/BF6 — edición del autor (pendiente o rechazada).
  editItems = signal<EditItem[]>([]);
  editUrgencia = signal<'normal' | 'urgente'>('normal');
  editNotas = signal('');
  editProyectoId = signal(''); // BF6 — obra editable
  proyectos = signal<Proyecto[]>([]); // BF6 — obras pickables (mismo scoping que crear)
  unidades = signal<string[]>([]);
  puedeGestionarSig = signal(false);
  /** CO4 — permiso explícito para aprobar/rechazar su propia requisición (Raykler). */
  puedeAutoaprobarSig = signal(false);
  confirmarQuitar = signal<string | null>(null);

  // DT3 — cambiar el artículo de un renglón ya aprobado (picker con TODO el catálogo).
  cambiandoItem = signal<RequisicionDetalleItem | null>(null);
  articulosCat = signal<ArticuloCat[]>([]);
  categoriasCat = signal<CategoriaInv[]>([]);
  /** Renglones con algo ya despachado (no se pueden cambiar). */
  private despachadoPorItem = computed(() => {
    const m: Record<string, number> = {};
    for (const a of this.avance()) if (a.item_id) m[a.item_id] = a.despachado ?? 0;
    return m;
  });
  /** DT3 — ¿se puede cambiar el artículo de este renglón? Gestor + sin despacho + req. viva. */
  puedeCambiarArticulo(it: RequisicionDetalleItem): boolean {
    const r = this.req();
    if (!r || !(this.puedeGestionarSig() || this.puedeGestionar())) return false;
    if (['pendiente', 'rechazada', 'cerrada', 'cancelada'].includes(r.estado)) return false; // pendiente: se edita/aprueba normal
    const d = this.despachadoPorItem()[it.id];
    // EM11.7 — lo ya despachado SE CONSERVA y el cambio aplica a lo que falta (mismo arreglo que SGC em11b): solo se bloquea
    // si el renglón ya está despachado completo.
    return d === undefined ? this.avance().length === 0 : d < it.cantidad;
  }
  abrirCambiarArticulo(it: RequisicionDetalleItem): void {
    this.cambiandoItem.set(it);
    if (!this.articulosCat().length) {
      this.inventario.getArticulos().then((a) => this.articulosCat.set(a)).catch(() => {});
      this.inventario.getCategorias().then((c) => this.categoriasCat.set(c)).catch(() => {});
    }
  }
  cerrarCambiarArticulo(): void {
    this.cambiandoItem.set(null);
  }
  async elegirArticuloNuevo(a: ArticuloCat): Promise<void> {
    const it = this.cambiandoItem();
    const r = this.req();
    if (!it || !r || this.procesando()) return;
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cambiar el artículo.'));
      return;
    }
    this.procesando.set(true);
    try {
      const res = await this.service.reemplazarArticuloRenglon(it.id, a.id, null, r.id);
      this.toast.success(
        res.cambiado
          ? res.compraYaAvanzo
            ? this.i18n.t('Artículo cambiado. La compra ya avanzó: avisa a Compras del cambio.')
            : this.i18n.t('Artículo cambiado.')
          : this.i18n.t('Ese ya es el artículo del renglón.'),
      );
      this.cambiandoItem.set(null);
      await this.refrescar();
    } catch (e) {
      const raw = e instanceof Error ? e.message : '';
      // Mensajes del RPC ya vienen en español y accionables; si es de permisos/técnico, se traduce.
      this.toast.error(
        /permission|42501|row-level|policy/i.test(raw) || !raw
          ? this.i18n.t('Tu rol no puede cambiar artículos de una requisición.')
          : raw,
      );
    } finally {
      this.procesando.set(false);
    }
  }

  bodegaOptions = computed(() => this.bodegas().map((b) => ({ id: b.id, label: b.nombre })));
  proyectoOptions = computed(() => this.proyectos().map((p) => ({ id: p.id, label: p.nombre })));
  private proyectosMap = computed(() => {
    const m: Record<string, string> = {};
    for (const p of this.proyectos()) m[p.id] = p.nombre;
    return m;
  });
  puedeGestionar = computed(() => this.ctx.esAdmin() || this.ctx.hasModulo('inventario'));
  esPendiente = computed(() => this.req()?.estado === 'pendiente');
  /** BH1 — Aprobar/Rechazar son actos de un TERCERO gestor: el servidor niega
   *  auto-aprobar ("No puedes aprobar tu propia requisición") y auto-rechazar
   *  ("No puedes rechazar tu propia solicitud"). La visibilidad del botón se deriva
   *  de la MISMA condición del guard: nunca se pinta al autor (salvo admin o el
   *  permiso explícito CO4 `puede_autoaprobar_requisicion`, p. ej. Raykler). Al
   *  autor sin ese permiso le queda "Cancelar" (puedeCancelar). */
  puedeAprobarORechazar = computed(
    () =>
      this.puedeGestionar() &&
      this.esPendiente() &&
      (!this.esAutor() || this.ctx.esAdmin() || this.puedeAutoaprobarSig()),
  );
  /** BF6 — una rechazada no es callejón: el autor la corrige y la reenvía. */
  esRechazada = computed(() => this.req()?.estado === 'rechazada');
  esAutor = computed(() => !!this.req()?.solicitante_id && this.req()?.solicitante_id === this.ctx.profile()?.id);
  /** BB10/BF6 — el autor (o admin) edita mientras esté pendiente O rechazada. */
  puedeEditar = computed(() => (this.esPendiente() || this.esRechazada()) && (this.esAutor() || this.ctx.esAdmin()));
  /** BA6 — cancelar: rol con permiso (o el autor de la pendiente). */
  puedeCancelar = computed(
    () => this.req()?.estado !== 'cancelada' && this.req()?.estado !== 'completada' && (this.puedeGestionarSig() || (this.esAutor() && this.esPendiente())),
  );
  puedeVerObra = computed(() => this.ctx.esAdmin() || this.ctx.hasModulo('proyectos') || this.ctx.puedeVerSubmodulo('proyectos.obras'));

  // BV10 — info de la fecha de necesidad (para el bloque destacado del detalle).
  necesidad = computed<NecesidadInfo>(() => necesidadInfo(this.req()?.fecha_necesidad, this.hoyISO));
  // BV11 — ¿puede editar la fecha? solicitante (mientras no esté completada/rechazada) o
  // inventario/flota-elevado. Espeja el gate del RPC requisicion_set_fecha_necesidad.
  puedeEditarFecha = computed(() => {
    const r = this.req();
    if (!r) return false;
    const fase = faseRequisicion(r.estado, r.fase);
    const autorEditable = this.esAutor() && (fase === 'pendiente' || fase === 'en_proceso');
    return autorEditable || this.ctx.esFlotaElevado() || this.ctx.hasModulo('inventario') || this.ctx.esAdmin();
  });

  /** BA6/CD7 — resumen del avance: "N de M renglones completados". Un renglón cuenta
   *  como completado si su pendiente (server: solicitado − despachado − cubierto) llegó
   *  a 0, ya sea por despacho o por material llegado a la obra (cubierto). */
  avanceResumen = computed(() => {
    const a = this.avance();
    if (!a.length) return null;
    const despachados = a.filter((i) => (i.despachado > 0 || (i.cubierto ?? 0) > 0) && i.pendiente <= 0).length;
    return { despachados, total: a.length };
  });
  /** CD7 — hay algo que mostrar en "Avance": un despacho o una cobertura por llegada. */
  hayDespachos = computed(() => this.avance().some((i) => i.despachado > 0 || (i.cubierto ?? 0) > 0));

  /**
   * DF4 (PROMPT 129) — "Requisición → recepción": las etapas REALES de ESTA
   * solicitud (no la analítica agregada de `sgc.requisicion_flujo_tiempos`,
   * que mide cuellos de botella entre MUCHAS requisiciones, no el estado de
   * una). Se deriva de `estado`/`fase`/`avance` ya cargados — no hay columnas
   * `transito_at`/`entregado_en` en este modelo, así que "Despachada" se
   * infiere de `hayDespachos()`, nunca de un timestamp inventado.
   */
  etapasFlujo = computed<{ label: string; lit: boolean; at: string | null }[]>(() => {
    const r = this.req();
    if (!r) return [];
    const fase = faseRequisicion(r.estado, r.fase);
    if (fase === 'rechazada') return [];
    return [
      { label: this.i18n.t('Solicitada'), lit: true, at: r.created_at },
      { label: this.i18n.t('Aprobada'), lit: !!r.atendido_en, at: r.atendido_en },
      { label: this.i18n.t('Despachada'), lit: this.hayDespachos(), at: null },
      { label: this.i18n.t('Recibida'), lit: fase === 'completada', at: r.cerrada_en ?? null },
    ];
  });

  fechaDe(at: string): string {
    return formatFechaMedia(at);
  }

  get online(): boolean {
    return this.net.online();
  }

  // ── CJ5 — conduce externo desde la requisición ──
  modoCE = signal(false);
  ceSinVincular = signal<ConduceExternoSinVincular[]>([]);
  ceCargando = signal(false);
  ceVinculando = signal(false);
  // EM11.5 — conduce suelto (sin requisición) que se liga al aprobar
  sueltos = signal<ConduceSueltoParaVincular[]>([]);
  sueltoId = signal('');
  /** Visible para quien gestiona la requisición, cuando ya es despachable (hay un
   *  despacho o renglones por salir). No en pendiente/rechazada/cancelada. */
  puedeConduceExterno = computed(() => {
    const e = this.req()?.estado;
    if (!e || !(this.puedeGestionar() || this.puedeGestionarSig())) return false;
    return ['aprobada', 'por_despachar', 'en_proceso', 'entregada'].includes(e);
  });

  constructor() {
    // DO1b — N3: la burbuja de Compa se veía "flotando" sobre la lista de
    // artículos; se empuja arriba mientras esta ficha está abierta.
    reservarEspacioCompa(64);
    void this.load();
  }

  private get id(): string {
    return this.route.snapshot.paramMap.get('id') ?? '';
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [r, av, eds, gestion, autoaprobar, at] = await Promise.all([
        this.service.detalle(this.id),
        this.service.avance(this.id).catch(() => [] as RequisicionAvanceItem[]),
        this.service.ediciones(this.id).catch(() => [] as RequisicionEdicion[]),
        this.service.puedeGestionar(this.id).catch(() => false),
        this.service.puedeAutoaprobar().catch(() => false),
        this.service.detalleFetchedAt(this.id),
      ]);
      if (!r) this.error.set(true);
      else this.req.set(r);
      this.avance.set(av);
      this.ediciones.set(eds);
      this.puedeGestionarSig.set(gestion);
      this.puedeAutoaprobarSig.set(autoaprobar);
      // BV4 — coberturas (best-effort, detrás de capacidad).
      this.service.cobertura(this.id).then((c) => this.coberturas.set(c)).catch(() => {});
      this.fetchedAt.set(at);
      // BC1 — si estamos offline y la data viene de caché, avisar que puede estar vieja.
      this.desincronizado.set(!this.net.online() && at != null);
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
    // Almacenes para el despacho (solo si puede gestionar).
    if (this.puedeGestionar()) {
      this.inventario.getBodegas().then((b) => this.bodegas.set(b)).catch(() => {});
    }
    // BF6 — obras para el selector de edición + resolver nombres en el historial.
    if (this.puedeEditar() || this.ediciones().length) {
      this.service.getProyectos().then((p) => this.proyectos.set(p)).catch(() => {});
    }
  }

  /** BC1 — pull-to-refresh manual: re-consulta el servidor. */
  async refrescar(): Promise<void> {
    if (this.refreshing()) return;
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Sin conexión. Se muestra la última versión guardada.'));
      return;
    }
    this.refreshing.set(true);
    await this.service.invalidarCache(this.id).catch(() => {});
    await this.load();
    this.refreshing.set(false);
  }

  private hoy(): string {
    return new Date().toISOString().slice(0, 10);
  }

  abrirAprobar(): void {
    this.modosPorRenglon.set({});
    this.faltanteOverride.set(null);
    this.modo.set('aprobar');
    void this.cargarSueltos();
  }
  /** EM11.5 — lista de conduces sin requisición de esta obra; vacía si no hay red o la RPC no responde. */
  private async cargarSueltos(): Promise<void> {
    this.sueltoId.set('');
    this.sueltos.set([]);
    if (!this.net.online()) return;
    this.sueltos.set(await this.conduces.conducesSueltos(this.req()?.proyecto_id ?? null));
  }
  sueltoNombre(c: ConduceSueltoParaVincular): string {
    const cod = '#' + c.id.slice(0, 6).toUpperCase();
    return [cod, c.fecha, c.motivo].filter(Boolean).join(' · ');
  }
  abrirRechazar(): void {
    this.modo.set('rechazar');
  }
  cancelarAccion(): void {
    this.modo.set('none');
  }

  // ── AT7 — stock por renglón según el almacén elegido (aprobador) ──
  async onBodegaElegida(id: string): Promise<void> {
    this.bodegaId.set(id);
    if (!id) return;
    try {
      const ex = await this.inventario.getExistencias(id);
      const map: Record<string, number> = {};
      for (const e of ex) map[e.articulo_id] = e.cantidad;
      this.stockPorArticulo.set(map);
    } catch {
      this.stockPorArticulo.set({});
    }
  }
  stockDe(it: RequisicionDetalleItem): number | null {
    if (!it.articulo_id || !this.bodegaId()) return null;
    return this.stockPorArticulo()[it.articulo_id] ?? 0;
  }

  async confirmarAprobar(): Promise<void> {
    const r = this.req();
    if (!r || this.procesando()) return;
    if (!this.bodegaId() && !this.todoCompra()) {
      this.toast.error(this.i18n.t('Elige el almacén de despacho.'));
      return;
    }
    if (this.sinCatalogo().length) {
      this.toast.error(this.i18n.t(MSG_RENGLON_SIN_CATALOGO));
      return;
    }
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para aprobar.'));
      return;
    }
    // EF4 — el aviso de compra solo si de verdad se envió a compra (según el resumen previo exacto).
    const rf = this.resumenFinal();
    this.procesando.set(true);
    try {
      const res = await this.service.aprobarRequisicion({
        id: r.id,
        bodegaId: this.todoCompra() ? null : this.bodegaId(),
        ubicacionOrigenId: this.todoCompra() ? null : this.ubicacionId(),
        faltanteACompra: this.faltanteACompra(),
        fecha: this.hoy(),
        responsable: this.responsable().trim() || null,
        observaciones: this.observaciones().trim() || null,
        // ED18 — `modo: 'comprar'` solo viaja en los renglones marcados (y solo si el servidor lo soporta).
        items: itemsConModo(
          r.items.map((i) => ({
            id: i.id,
            articulo_id: i.articulo_id,
            descripcion: i.descripcion,
            cantidad: i.cantidad,
            unidad: i.unidad,
            talla: i.talla,
          })),
          this.modoComprarDisponible ? this.modosPorRenglon() : {},
        ),
      });
      this.toast.success(
        this.i18n.t(
          this.todoCompra()
            ? 'Requisición aprobada. Todo se envió a compra.'
            : rf && rf.aCompra > 0
              ? 'Requisición aprobada. Se despachó lo disponible; el faltante generó una compra.'
              : rf && rf.pendiente > 0
                ? 'Requisición aprobada. Se despachó lo disponible; el faltante quedó pendiente.'
                : 'Requisición aprobada. Se despachó lo solicitado.',
        ),
      );
      if (res.errorUbicacion) {
        // La aprobación ya quedó hecha; solo la ubicación no se pudo fijar (inactiva, ajena o el conduce ya se publicó).
        this.toast.error(this.i18n.t('La requisición se aprobó, pero no se pudo fijar la ubicación de origen. Avisa a Tecnología.'));
      }
      if (res.ubicacionPendiente) {
        this.toast.show(this.i18n.t('Quedó en Por despachar. La ubicación de origen se precarga al despachar.'), 'info', 6000);
      }
      // EM11.5 — la aprobación ya quedó hecha; ligar el conduce suelto elegido es un paso aparte que puede fallar solo.
      const suelto = this.sueltoId();
      if (suelto) {
        try {
          await this.conduces.vincularConduceSuelto(r.id, suelto);
          this.toast.success(this.i18n.t('Conduce vinculado a la requisición.'));
        } catch (e) {
          this.toast.error(
            this.i18n.t('La requisición se aprobó, pero no se pudo vincular el conduce.') + ' ' + (e instanceof Error ? e.message : ''),
          );
        }
      }
      this.motion.momento('aprobado'); // CL2 F4 — aprobación de requisición
      this.modo.set('none');
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo aprobar.'));
    } finally {
      this.procesando.set(false);
    }
  }

  async confirmarRechazar(): Promise<void> {
    const r = this.req();
    if (!r || this.procesando()) return;
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para rechazar.'));
      return;
    }
    // DS-24 — motivo obligatorio (mismo mínimo que el RPC: 10 caracteres sin espacios sobrantes).
    if (this.motivoRechazoFalta() > 0) {
      this.toast.error(this.i18n.t('Escribe el motivo del rechazo (mínimo 10 caracteres).'));
      return;
    }
    this.procesando.set(true);
    try {
      await this.service.rechazarRequisicion(r.id, this.rechazoNota().trim());
      this.toast.success(this.i18n.t('Requisición rechazada.'));
      this.modo.set('none');
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo rechazar.'));
    } finally {
      this.procesando.set(false);
    }
  }

  // ── BB10/BF6 — editar la requisición pendiente o rechazada ──
  async abrirEditar(): Promise<void> {
    const r = this.req();
    if (!r) return;
    this.editUrgencia.set(r.urgencia === 'urgente' ? 'urgente' : 'normal');
    this.editNotas.set(r.notas ?? '');
    this.editProyectoId.set(r.proyecto_id ?? '');
    if (!this.proyectos().length) {
      this.service.getProyectos().then((p) => this.proyectos.set(p)).catch(() => {});
    }
    this.editItems.set(
      r.items.map((i) => ({
        id: i.id,
        articulo_id: i.articulo_id,
        descripcion: i.descripcion,
        cantidad: i.cantidad,
        unidad: i.unidad ?? 'UND',
        talla: i.talla,
      })),
    );
    this.modo.set('editar');
    // Unidades para el desplegable de renglones no catalogados (AU13).
    if (!this.unidades().length) {
      this.inventario
        .getUnidades()
        .then((u) => this.unidades.set(combinarUnidades(u.map((x) => x.nombre || x.codigo))))
        .catch(() => this.unidades.set(combinarUnidades([])));
    }
  }

  esCustomEdit(it: EditItem): boolean {
    return !it.articulo_id;
  }
  setCantidadEdit(id: string, v: number): void {
    this.editItems.update((l) => l.map((it) => (it.id === id ? { ...it, cantidad: Math.max(0, v || 0) } : it)));
  }
  setUnidadEdit(id: string, u: string): void {
    this.editItems.update((l) => l.map((it) => (it.id === id ? { ...it, unidad: u } : it)));
  }
  pedirQuitarEdit(id: string): void {
    this.confirmarQuitar.set(id);
  }
  cancelarQuitar(): void {
    this.confirmarQuitar.set(null);
  }
  confirmarQuitarEdit(): void {
    const id = this.confirmarQuitar();
    if (id) this.editItems.update((l) => l.filter((it) => it.id !== id));
    this.confirmarQuitar.set(null);
  }

  async guardarEdicion(): Promise<void> {
    const r = this.req();
    if (!r || this.procesando()) return;
    const items = this.editItems().filter((it) => it.cantidad > 0);
    if (!items.length) {
      this.toast.error(this.i18n.t('Deja al menos un renglón con cantidad.'));
      return;
    }
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para guardar los cambios.'));
      return;
    }
    this.procesando.set(true);
    try {
      const { reenviada } = await this.service.editar({
        id: r.id,
        urgencia: this.editUrgencia(),
        notas: this.editNotas().trim() || null,
        proyectoId: this.editProyectoId() || null,
        items: items.map((it) => ({
          articulo_id: it.articulo_id,
          descripcion: it.descripcion,
          cantidad: it.cantidad,
          unidad: it.unidad,
          talla: it.talla,
        })),
      });
      this.toast.success(reenviada ? this.i18n.t('Requisición corregida y reenviada para aprobación.') : this.i18n.t('Requisición actualizada.'));
      this.modo.set('none');
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo guardar.'));
    } finally {
      this.procesando.set(false);
    }
  }

  /** BF6 — resumen legible del diff de una edición (para el aprobador y el autor). */
  resumenCambios(e: RequisicionEdicion): string[] {
    const c = e.cambios as { antes?: Record<string, unknown>; despues?: Record<string, unknown>; reenviada?: boolean } | null;
    if (!c || !c.antes || !c.despues) return [];
    const a = c.antes;
    const d = c.despues;
    const map = this.proyectosMap();
    const out: string[] = [];
    if (c.reenviada) out.push('🔄 Corregida y reenviada tras rechazo');
    if (a['proyecto_id'] !== d['proyecto_id']) {
      const na = (a['proyecto_id'] && map[a['proyecto_id'] as string]) || 'obra anterior';
      const nd = (d['proyecto_id'] && map[d['proyecto_id'] as string]) || 'obra nueva';
      out.push(`🏗️ Obra: ${na} → ${nd}`);
    }
    if (a['urgencia'] !== d['urgencia']) out.push(`Urgencia: ${a['urgencia'] === 'urgente' ? 'urgente' : 'normal'} → ${d['urgencia'] === 'urgente' ? 'urgente' : 'normal'}`);
    const na = Array.isArray(a['items']) ? (a['items'] as unknown[]).length : null;
    const nd = Array.isArray(d['items']) ? (d['items'] as unknown[]).length : null;
    if (na !== null && nd !== null && na !== nd) out.push(`Renglones: ${na} → ${nd}`);
    if ((a['notas'] ?? '') !== (d['notas'] ?? '')) out.push('Notas actualizadas');
    return out;
  }

  // ── BV11 — editar la fecha de necesidad (offline-safe por outbox) ──
  abrirEditarFecha(): void {
    this.fechaNecesidadEdit.set(this.req()?.fecha_necesidad ?? '');
    this.fechaMotivo.set('');
    this.modo.set('fecha');
  }
  async guardarFecha(): Promise<void> {
    const r = this.req();
    if (!r || this.procesando()) return;
    const fecha = this.fechaNecesidadEdit();
    if (!fecha) {
      this.toast.error(this.i18n.t('Elige la fecha de necesidad.'));
      return;
    }
    this.procesando.set(true);
    try {
      await this.service.setFechaNecesidad(r.id, fecha, this.fechaMotivo().trim() || null);
      // Optimista: refleja la fecha ya (el outbox la confirmará al drenar).
      this.req.update((cur) => (cur ? { ...cur, fecha_necesidad: fecha } : cur));
      this.toast.success(this.i18n.t('Fecha de necesidad actualizada.'));
      this.modo.set('none');
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo actualizar la fecha.'));
    } finally {
      this.procesando.set(false);
    }
  }

  // ── BV4 — quitar una cobertura dudosa (aprobador) ──
  async quitarCobertura(c: RequisicionCobertura): Promise<void> {
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para quitar la cobertura.'));
      return;
    }
    try {
      await this.service.desvincularCobertura(c.id);
      this.coberturas.update((list) => list.filter((x) => x.id !== c.id));
      this.toast.success(this.i18n.t('Cobertura quitada.'));
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo quitar la cobertura.'));
    }
  }

  // ── BA6 — cancelar con motivo ──
  abrirCancelar(): void {
    this.rechazoNota.set('');
    this.modo.set('cancelar');
  }
  async confirmarCancelar(): Promise<void> {
    const r = this.req();
    if (!r || this.procesando()) return;
    const motivo = this.rechazoNota().trim();
    if (!motivo) {
      this.toast.error(this.i18n.t('Escribe el motivo de la cancelación.'));
      return;
    }
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cancelar.'));
      return;
    }
    this.procesando.set(true);
    try {
      await this.service.cancelar(r.id, motivo);
      this.toast.success(this.i18n.t('Requisición cancelada.'));
      this.modo.set('none');
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo cancelar.'));
    } finally {
      this.procesando.set(false);
    }
  }

  // ── CJ5 — conduce externo (camión de tercero) desde la requisición ──
  async abrirConduceExterno(): Promise<void> {
    this.modoCE.set(true);
    // Carga la lista de conduces externos emitidos sin requisición (para "Vincular").
    if (!this.net.online()) return;
    this.ceCargando.set(true);
    try {
      this.ceSinVincular.set(await this.conduces.conducesExternosSinVincular(this.req()?.proyecto_id ?? null));
    } catch {
      this.ceSinVincular.set([]);
    } finally {
      this.ceCargando.set(false);
    }
  }
  cerrarConduceExterno(): void {
    this.modoCE.set(false);
  }
  /** "Nuevo": abre el formulario de conduce externo prellenado con la obra + el
   *  despacho existente (si lo hay → no sale material dos veces). */
  nuevoConduceExterno(): void {
    const r = this.req();
    if (!r) return;
    this.modoCE.set(false);
    void this.router.navigate(['/transporte/conduce-externo'], {
      queryParams: {
        requisicion: r.id,
        salida: r.salida_id ?? null,
        destinoProyecto: r.proyecto_id ?? null,
        destinoNombre: r.proyecto_nombre ?? null,
        reqCodigo: this.codigo(r.folio),
      },
    });
  }
  /** "Vincular existente": liga un conduce externo ya emitido a esta requisición. */
  async vincularConduceExterno(ce: ConduceExternoSinVincular): Promise<void> {
    const r = this.req();
    if (!r || this.ceVinculando()) return;
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para vincular.'));
      return;
    }
    this.ceVinculando.set(true);
    try {
      await this.conduces.vincularConduceExterno(r.id, ce.id);
      this.toast.success(this.i18n.t('Conduce externo vinculado a la requisición.'));
      this.modoCE.set(false);
      await this.refrescar();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo vincular.'));
    } finally {
      this.ceVinculando.set(false);
    }
  }
  ceNombre(ce: ConduceExternoSinVincular): string {
    return ce.numero || ce.transporta || ce.transporta_texto || this.i18n.t('Conduce externo');
  }

  // ── Navegación a documentos vinculados ──
  verConduce(): void {
    const salida = this.req()?.salida_id;
    if (salida) void this.router.navigate(['/transporte/conduce-detalle', salida]);
  }
  verObra(): void {
    const id = this.req()?.proyecto_id;
    if (id && this.puedeVerObra()) void this.router.navigate(['/proyectos', id]);
  }

  estadoLabel(e: string): string {
    switch (e) {
      case 'pendiente': return this.i18n.t('Pendiente');
      case 'aprobada': return this.i18n.t('Aprobada');
      case 'por_despachar': return this.i18n.t('Por despachar');
      case 'entregada': return this.i18n.t('Entregada');
      case 'completada':
      case 'cerrada': return this.i18n.t('Completada');
      case 'rechazada': return this.i18n.t('Rechazada');
      case 'cancelada': return this.i18n.t('Cancelada');
      default: return e;
    }
  }

  /** EF6 — comparte el PDF de la requisición (share sheet → WhatsApp / descarga en web). */
  pdfBusy = signal(false);
  async compartirPdf(): Promise<void> {
    const r = this.req();
    if (!r || this.pdfBusy()) return;
    this.pdfBusy.set(true);
    try {
      await this.reqPdf.compartir(r, this.avance(), this.estadoLabel(r.estado));
    } catch (e) {
      // El usuario cerró la hoja de compartir: no es un error.
      if (!(e instanceof Error && /cancel|abort|dismiss/i.test(`${e.name} ${e.message}`))) {
        this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo generar el PDF.'));
      }
    } finally {
      this.pdfBusy.set(false);
    }
  }

  back(): void {
    this.location.back();
  }
}
