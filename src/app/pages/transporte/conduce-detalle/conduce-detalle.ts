import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { DocQr } from '../../../shared/ui/doc-qr/doc-qr';
import { MOTIVO_MIN, motivoFalta, motivoLongitud } from '../../../core/util/motivo';
import { SignaturePad } from '../../../shared/ui/signature-pad/signature-pad';
import { BottomSheet } from '../../../shared/ui/bottom-sheet/bottom-sheet';
import { SelectList, SelectOption } from '../../../shared/ui/select-list/select-list';
import { ConducesService, ConduceDetalle, ConduceDetalleItem, ReceptorDisponible } from '../../../core/services/conduces.service';
import { ConducePdfService } from '../../../core/services/conduce-pdf.service';
import { NavGuardService } from '../../../core/services/nav-guard.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { formatFecha, formatFechaHumana, formatFechaRelativa } from '../../../core/util/fecha';
// AU15 — etiquetas desde el diccionario central (ya no mapas locales por pantalla).
import { CONDUCE_MOTIVO_LABELS, humanizarEnum, traducir } from '../../../core/util/dominio-labels';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MOTION_DIRECTIVES } from '../../../shared/motion';
import { SyncService } from '../../../core/sync/sync.service';
import { OutboxOp } from '../../../core/db/app-db';
import { tipoOpLabel } from '../../../core/util/outbox-labels';
import { TransferenciaDeConduce } from '../../../core/util/transferencia.util';

/**
 * AL9/AL13/AL4 — Detalle de un conduce (documento). Fuente única abierta desde
 * "Pendiente entrega", "Por confirmar", "Confirmaciones" e "Histórico". Refleja
 * SIEMPRE el portador y estado actual (arregla el render de fila vieja tras una
 * transferencia). Base visual del "Ver conduce" (PDF) de la FASE 2.
 */
@Component({
  selector: 'app-conduce-detalle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, Skeleton, EmptyState, ConfirmDialog, DocQr, SignaturePad, BottomSheet, SelectList, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './conduce-detalle.html',
  styleUrl: './conduce-detalle.scss',
})
export class ConduceDetallePage {
  private conduces = inject(ConducesService);
  private pdf = inject(ConducePdfService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private navGuard = inject(NavGuardService);
  private toast = inject(ToastService);
  private network = inject(NetworkService);
  private userCtx = inject(UserContextService);
  private i18n = inject(I18nService);
  private sync = inject(SyncService);

  fmtFecha = formatFecha;
  fmtFechaHora = formatFechaHumana;
  fmtFechaRelativa = formatFechaRelativa;

  salidaId = this.route.snapshot.paramMap.get('salidaId') ?? '';
  loading = signal(true);
  detalle = signal<ConduceDetalle | null>(null);
  generando = signal(false);
  /** CW1 — este conduce no existe en el servidor (nunca se aceptó la creación):
   *  la op RAÍZ sigue en el outbox. Null = no aplica (se cargó bien o aún no se sabe). */
  soloLocal = signal<OutboxOp | null>(null);
  tipoLabel = tipoOpLabel;
  descartandoLocal = signal(false);

  // BZ2 — ¿puede gestionar la bandeja de material no catalogado? (mismo gate que el RPC).
  puedeGestionarLibres = computed(() => this.userCtx.esFlotaElevado() || this.userCtx.hasModulo('inventario'));
  /** BZ2 — materiales de este conduce aún sin catalogar (sin artículo vinculado). No
   *  distingue declinados de pendientes (eso lo resuelve la bandeja server-side); es
   *  solo el rótulo del enlace "→ ver". */
  sinCatalogarCount = computed(() => (this.detalle()?.items_libres ?? []).filter((l) => !l.articulo_vinculado_id).length);

  /** BZ2 — abre la bandeja de material no catalogado filtrada por ESTE conduce, donde
   *  se ve cada material con su estado (pendiente / vinculado / declinado). */
  verMaterialNoCatalogado(): void {
    void this.router.navigate(['/inventario/material-no-catalogado'], { queryParams: { conduce: this.salidaId } });
  }

  /** BM5 — "2 atados" cuando el renglón se capturó por empaque (cantidad en base).
   *  Devuelve null si fue por unidad base (factor 1). */
  empaqueLabel(it: ConduceDetalleItem): string | null {
    const f = it.factor_aplicado ?? 1;
    if (!it.unidad_capturada || f <= 1 || it.cantidad <= 0) return null;
    const n = Math.round((it.cantidad / f) * 100) / 100;
    return `${n} ${it.unidad_capturada}${n === 1 ? '' : 's'}`;
  }
  confirmarEliminar = signal(false);
  eliminando = signal(false);
  // DX11 — motivo obligatorio de la anulación (espeja anular_conduce, >= 10).
  readonly motivoMin = MOTIVO_MIN;
  motivoEliminar = signal('');
  motivoEliminarLongitud = computed(() => motivoLongitud(this.motivoEliminar()));
  motivoEliminarFalta = computed(() => motivoFalta(this.motivoEliminar()));
  /** AT10 — marcar/desmarcar el conduce como dato de prueba (admin). */
  marcandoPrueba = signal(false);
  esAdmin = computed(() => this.userCtx.esAdmin());
  /** AS5 — url de la foto ampliada (lightbox). */
  lightboxUrl = signal<string | null>(null);
  /** AS2 — firma remota del despachante. */
  private sigPad = viewChild<SignaturePad>('despPad');
  firmandoDespachante = signal(false);
  firmaLista = signal(false);
  guardandoFirma = signal(false);

  /**
   * AV1 — ¿soy un despachante ELEGIBLE? (matriz única server-side
   * `es_despachante_elegible`, leída vía mis_conduces_por_firmar). null = aún no
   * resuelto / sin señal → no se ofrece el pad. Solo se resuelve cuando soy el
   * despachante designado y falta mi firma.
   */
  despachanteElegible = signal<boolean | null>(null);

  /** AS2 — ¿soy el despachante designado de este conduce y falta mi firma? */
  private soyDespachanteDesignado = computed(() => {
    const d = this.detalle();
    if (!d) return false;
    return !!d.firma_despachante_pendiente && d.despachante_usuario_id === this.userCtx.profile()?.id;
  });

  /** AS2/AV1 — ¿puedo firmar? Soy el designado Y mi rol es elegible (nunca ofrecer
   *  el pad a un inelegible: la firma que dibuje será rechazada por el servidor). */
  puedeFirmarDespachante = computed(() => this.soyDespachanteDesignado() && this.despachanteElegible() === true);

  /** AV1 — soy el despachante designado PERO mi rol NO es elegible: el conduce
   *  quedó con un despachante inválido (datos viejos) y requiere corrección
   *  (reasignar despachante). Se muestra un estado claro en vez del pad. */
  despachanteRequiereCorreccion = computed(() => this.soyDespachanteDesignado() && this.despachanteElegible() === false);

  /** AS3 — "Motivo" legible: prefiere la etiqueta del servidor (homologada con la
   *  web), cae al mapa local y por último prettifica el valor crudo. */
  motivoLabel = computed(() => {
    const d = this.detalle();
    if (d?.motivo_label) return d.motivo_label;
    const m = d?.motivo;
    if (!m) return '';
    return CONDUCE_MOTIVO_LABELS[m] ?? humanizarEnum(m);
  });

  /** EM15 — transferencias abiertas de ESTE conduce: «ofrecida a X — esperando» (quien ofrece) / «Te ofrecieron» (quien recibe). */
  transf = signal<TransferenciaDeConduce>({ ofrecidaA: null, recibidaId: null, aceptadaLocal: false });
  /** EM15 — «Transporta»: al aceptar en el teléfono cambia en el acto (aunque la op aún no haya salido). */
  transporta = computed(() => {
    if (this.transf().aceptadaLocal) return this.userCtx.profile()?.nombre || this.detalle()?.conductor || '—';
    return this.detalle()?.conductor || '—';
  });
  /** EM15 — ir a aceptar con foto y firma (misma pantalla que la bandeja de transferencias). */
  irAAceptar(): void {
    void this.router.navigate(['/transporte/conduce-transferencias']);
  }

  /** AS3 — "Entregado por" = despachante (quien entregó el material al chofer). */
  entregadoPor = computed(() => this.detalle()?.despachante || '—');

  /** AS5 — abre/cierra la foto de evidencia en grande. */
  verGrande(url: string | null | undefined): void {
    if (url) this.lightboxUrl.set(url);
  }
  cerrarLightbox(): void {
    this.lightboxUrl.set(null);
  }

  faseLabel = computed(() => {
    const d = this.detalle();
    if (!d) return '';
    return traducir('conduce_fase', d.fase || d.estado) || '—';
  });
  incompleto = computed(() => this.detalle()?.estado === 'entregado_incompleto');
  entregado = computed(() => {
    const e = this.detalle()?.estado ?? '';
    return e !== 'despachado' && e !== 'anulado';
  });
  destino = computed(() => {
    const d = this.detalle();
    return d?.proyecto || d?.destino_almacen || '—';
  });

  /**
   * AQ10 — mostrar "Eliminar" solo cuando el estado/rol lo permite: el conduce está
   * PENDIENTE (despachado, sin receptor) y el usuario es el emisor o un admin. El
   * server (anular_conduce) revalida; esto solo evita ofrecer una acción que fallaría.
   */
  puedeEliminar = computed(() => {
    const d = this.detalle();
    if (!d) return false;
    const pendiente = d.estado === 'despachado' && !d.recibido_por;
    const soyEmisor = !!d.creado_por && d.creado_por === this.userCtx.profile()?.id;
    return pendiente && (soyEmisor || this.userCtx.esAdmin());
  });

  // ── CK4 — "Entregar a": asignar/cambiar quién recibe (confirma) el conduce ──────
  /** Receptor designado optimista tras asignar (antes de que el server recargue). */
  private receptorOptimista = signal<string | null>(null);
  /** "Entregar a" actual: receptor designado (firma pendiente) o null = Sin asignar. */
  receptorDesignado = computed(() => this.receptorOptimista() ?? this.detalle()?.firma_pendiente_nombre ?? null);
  /** ¿Puede asignar/cambiar quién recibe? Mismo predicado que el servidor: flota
   *  elevada o el creador, mientras no se haya confirmado la recepción ni anulado. */
  puedeAsignarReceptor = computed(() => {
    const d = this.detalle();
    if (!d) return false;
    const abierto = d.estado !== 'anulado' && !d.recibido_por;
    const soyCreador = !!d.creado_por && d.creado_por === this.userCtx.profile()?.id;
    return abierto && (this.userCtx.esFlotaElevado() || soyCreador);
  });
  /** ¿Rol elevado? Habilita "Buscar otra persona" fuera de la obra (→ forzar). */
  esElevado = computed(() => this.userCtx.esFlotaElevado());

  /** DS-50 — estado de registro contable (solo roles de gestión), en lenguaje de obra: sin jerga. */
  syncEstado = signal<string | null>(null);
  syncLabel = computed(() => {
    switch (this.syncEstado()) {
      case 'sincronizado':
        return this.i18n.t('Registrado en el sistema contable');
      // DX12 — mismo vocabulario que la web (Tecnología › Sincronización con Odoo): el conduce
      // YA está guardado; lo contable se reintenta solo. Nada técnico que pedirle al usuario.
      case 'pendiente':
      case 'degradado':
        return this.i18n.t('Guardado. Se registrará solo en el sistema contable.');
      // EB-13 — la obra de destino aún no tiene ubicación en el sistema contable: NO va al tránsito
      // genérico en silencio; se queda esperando a que Tecnología la vincule. Detrás de capacidad:
      // el estado lo escribe SGC (PROMPT-158 F3); hasta entonces nunca llega.
      case 'pendiente_ubicacion_obra':
      case 'pendiente_ubicacion':
        return this.i18n.t('Pendiente de ubicación de obra: la obra aún no está vinculada en el sistema contable. Tecnología la vincula y el conduce sigue solo.');
      case 'incierto':
      case 'error':
        return this.i18n.t('Odoo no responde; tu conduce quedó guardado y se enviará solo. Si sigue así, avisa a Tecnología.');
      default:
        return '';
    }
  });

  receptorSheet = signal(false);
  cargandoReceptores = signal(false);
  asignandoReceptor = signal(false);
  private receptores = signal<ReceptorDisponible[]>([]);
  /** Opciones del picker: receptores vinculados a la obra (receptores_disponibles). */
  receptorOpciones = computed<SelectOption[]>(() =>
    this.receptores().map((r) => ({ id: r.id, label: r.detalle ? `${r.nombre} · ${r.detalle}` : r.nombre, icon: '📥' })),
  );
  /** "Buscar otra persona" (solo elevados → forzar): búsqueda server-side de usuarios. */
  buscarOtros = signal(false);
  otrosQuery = signal('');
  private otros = signal<{ id: string; nombre: string }[]>([]);
  otrosOpciones = computed<SelectOption[]>(() => this.otros().map((u) => ({ id: u.id, label: u.nombre, icon: '🔎' })));
  /** Confirmación pendiente de asignar a alguien fuera de la obra (forzar). */
  confirmForzar = signal<{ id: string; nombre: string } | null>(null);

  // DM-23 — "Anterior/Siguiente" sobre la MISMA lista filtrada desde la que se abrió
  // el conduce (ids recibidos por Router state desde la lista de origen, que ya
  // persiste sus filtros). Si se entra directo (notificación, deep-link), no hay
  // lista → los botones no se muestran. Mismo patrón que la web (ronda DM).
  private readonly listaIds: string[] = (history.state?.['ids'] as string[] | undefined) ?? [];
  readonly listaTotal = this.listaIds.length;
  posicionActual = computed(() => this.listaIds.indexOf(this.salidaId));
  hayListaNav = computed(() => this.listaIds.length > 1 && this.posicionActual() !== -1);
  idAnterior = computed(() => (this.posicionActual() > 0 ? this.listaIds[this.posicionActual() - 1] : null));
  idSiguiente = computed(() =>
    this.posicionActual() !== -1 && this.posicionActual() < this.listaIds.length - 1
      ? this.listaIds[this.posicionActual() + 1]
      : null,
  );
  buscandoPendiente = signal(false);

  constructor() {
    void this.load();
  }

  /** DM-23 — navega a otro conduce preservando la lista. Este componente lee
   *  `salidaId`/la lista UNA vez (constructor/campo), así que un simple
   *  `router.navigate` al mismo path con otro `:salidaId` no lo reactiva — se
   *  fuerza un ciclo de destrucción/creación rebotando por conduces-hub
   *  (`skipLocationChange`, invisible en la URL). */
  private async navegarAConduce(id: string): Promise<void> {
    await this.router.navigateByUrl('/transporte/conduces-hub', { skipLocationChange: true });
    await this.router.navigate(['/transporte/conduce-detalle', id], { state: { ids: this.listaIds } });
  }

  irAnterior(): void {
    const id = this.idAnterior();
    if (id) void this.navegarAConduce(id);
  }

  irSiguiente(): void {
    const id = this.idSiguiente();
    if (id) void this.navegarAConduce(id);
  }

  /** DM-23 — "Siguiente pendiente para mí": el próximo conduce, entre los que
   *  esperan algo de esta persona (por firmar o por confirmar entrega), que no sea
   *  el actual. Prioriza por firmar (acción más urgente) y luego por fecha. */
  async irSiguientePendiente(): Promise<void> {
    if (this.buscandoPendiente()) return;
    this.buscandoPendiente.set(true);
    try {
      const actual = this.salidaId;
      const [porFirmar, pendEntrega] = await Promise.all([
        this.conduces.misConducesPorFirmar().catch(() => []),
        this.conduces.misConducesPendientesEntrega().catch(() => []),
      ]);
      const candidato = porFirmar.find((r) => r.id !== actual) ?? pendEntrega.find((r) => r.id !== actual);
      if (!candidato) {
        this.toast.show(this.i18n.t('No tienes otros conduces pendientes por firmar o confirmar.'), 'info');
        return;
      }
      await this.navegarAConduce(candidato.id);
    } finally {
      this.buscandoPendiente.set(false);
    }
  }

  // ── CK4 — acciones "Entregar a" ─────────────────────────────────────────────
  async abrirAsignarReceptor(): Promise<void> {
    const d = this.detalle();
    if (!d) return;
    this.buscarOtros.set(false);
    this.otrosQuery.set('');
    this.otros.set([]);
    this.receptorSheet.set(true);
    this.cargandoReceptores.set(true);
    try {
      this.receptores.set(await this.conduces.receptoresDisponibles(d.proyecto_id, d.bodega_id));
    } catch {
      this.receptores.set([]);
    } finally {
      this.cargandoReceptores.set(false);
    }
  }

  cerrarReceptorSheet(): void {
    this.receptorSheet.set(false);
    this.confirmForzar.set(null);
  }

  onReceptorPicked(id: string): void {
    const r = this.receptores().find((x) => x.id === id);
    if (r) void this.asignarReceptor(r.id, r.nombre, false);
  }

  async buscarOtrosUsuarios(q: string): Promise<void> {
    this.otrosQuery.set(q);
    if (q.trim().length < 2) {
      this.otros.set([]);
      return;
    }
    try {
      this.otros.set(await this.conduces.buscarUsuariosReceptor(q));
    } catch {
      this.otros.set([]);
    }
  }

  onOtroPicked(id: string): void {
    const u = this.otros().find((x) => x.id === id);
    if (u) this.confirmForzar.set(u); // fuera de la obra → pide confirmación antes de forzar
  }

  /** Encola la asignación (outbox, idempotente); optimista en UI, errores en el outbox. */
  async asignarReceptor(usuarioId: string, nombre: string, forzar: boolean): Promise<void> {
    if (this.asignandoReceptor()) return;
    this.asignandoReceptor.set(true);
    try {
      await this.conduces.asignarReceptorConduce(this.salidaId, usuarioId, forzar);
      this.receptorOptimista.set(nombre);
      this.cerrarReceptorSheet();
      this.toast.success(
        this.network.online()
          ? this.i18n.t('Entrega asignada a {nombre}.', { nombre })
          : this.i18n.t('Se asignará al reconectar: {nombre}.', { nombre }),
      );
      void this.load();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo asignar quién recibe.'));
    } finally {
      this.asignandoReceptor.set(false);
    }
  }

  // ── AS2 — firmar como despachante ───────────────────────────────────────────
  onFirmaChange(hasContent: boolean): void {
    this.firmaLista.set(hasContent);
  }

  async firmarComoDespachante(): Promise<void> {
    if (this.guardandoFirma()) return;
    const blob = await this.sigPad()?.toBlob();
    if (!blob) {
      this.toast.error(this.i18n.t('Firma en el recuadro para continuar.'));
      return;
    }
    this.guardandoFirma.set(true);
    try {
      await this.conduces.firmarComoDespachante(this.salidaId, blob);
      this.toast.success(this.i18n.t('Conduce firmado. El chofer ya puede marcar la entrega.'));
      this.firmandoDespachante.set(false);
      this.firmaLista.set(false);
      await this.load();
    } catch (e) {
      // AV1 — defensa en profundidad: si el servidor rechaza por rol no elegible
      // (DESP_INELEGIBLE), pasar al estado de corrección y mostrar el porqué limpio.
      const msg = e instanceof Error ? e.message : this.i18n.t('No se pudo firmar el conduce.');
      if (msg.includes('DESP_INELEGIBLE')) {
        this.despachanteElegible.set(false);
        this.firmandoDespachante.set(false);
        this.firmaLista.set(false);
        this.toast.error(msg.replace(/^.*DESP_INELEGIBLE:\s*/, ''));
      } else {
        this.toast.error(msg);
      }
    } finally {
      this.guardandoFirma.set(false);
    }
  }

  async load(): Promise<void> {
    if (!this.salidaId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.soloLocal.set(null);
    try {
      const d = await this.conduces.conduceDetalleApp(this.salidaId);
      this.detalle.set(d);
      void this.conduces.transferenciaDeConduce(this.salidaId).then((t) => this.transf.set(t));
      this.syncEstado.set(null);
      if (this.userCtx.esFlotaElevado() || this.userCtx.esTecnologia()) {
        if (d.odoo_sync_estado) this.syncEstado.set(d.odoo_sync_estado);
        else void this.conduces.estadoSyncConduce(this.salidaId).then((e) => this.syncEstado.set(e));
      }
      // CK4 — si el server ya refleja el receptor designado, suelta el optimista
      // (fuente única = server); offline aún en null → se conserva lo elegido.
      if (d.firma_pendiente_nombre) this.receptorOptimista.set(null);
      // AV1 — si soy el despachante designado y falta mi firma, resolver la
      // elegibilidad desde la matriz única server-side antes de ofrecer el pad.
      this.despachanteElegible.set(null);
      if (d.firma_despachante_pendiente && d.despachante_usuario_id === this.userCtx.profile()?.id) {
        try {
          this.despachanteElegible.set(await this.conduces.soyDespachanteElegiblePara(this.salidaId));
        } catch {
          /* sin señal → queda null (no se ofrece el pad; el servidor sigue como defensa) */
        }
      }
    } catch (e) {
      // CW1 — el servidor no tiene este conduce. Antes de mostrar un error genérico
      // sin salida, revisa si la CREACIÓN sigue atascada en el outbox local: si es
      // así, esto no es "sin conexión", es un conduce que nunca se aceptó — hay que
      // darle al chofer una forma real de verlo/descartarlo desde aquí mismo (antes
      // no la tenía: el detalle solo existía si el servidor ya lo confirmaba).
      const op = await this.sync.getOp(this.salidaId);
      if (op && (op.tipo_op === 'conduce_simple' || op.tipo_op === 'conduce_transportista')) {
        this.soloLocal.set(op);
      } else {
        this.toast.error(e instanceof Error ? e.message : this.i18n.t('No pudimos cargar el conduce.'));
      }
    } finally {
      this.loading.set(false);
    }
  }

  /** CW1 — mensaje para el callejón sin salida de un conduce solo-local (nunca
   *  llegó al servidor): qué se guardó, cuándo, y por qué sigue atascado. */
  mensajeLocal(op: OutboxOp): string {
    const base = this.i18n.t('Se guardó en tu teléfono como {tipo}. Nunca llegó a registrarse en el servidor.', {
      tipo: this.tipoLabel(op.tipo_op),
    });
    if (op.error_msg) return `${base} ${op.error_msg}`;
    return `${base} ${this.i18n.t('Creado {cuando}.', { cuando: this.fmtFechaRelativa(op.capturado_en) })}`;
  }

  /** CW1 — reintenta ahora mismo el envío de la creación atascada. */
  reintentarLocal(): void {
    const op = this.soloLocal();
    if (!op) return;
    void this.sync.retry(op.id);
    this.toast.show(this.i18n.t('Reintentando el envío…'), 'info');
    this.navGuard.back('/transporte/conduces-hub');
  }

  /** CW1 — descarta la creación local (y cualquier op dependiente, p. ej.
   *  "entregado") que nunca llegó al servidor. No hay nada que anular allá. */
  async descartarLocal(): Promise<void> {
    const op = this.soloLocal();
    if (!op || this.descartandoLocal()) return;
    this.descartandoLocal.set(true);
    try {
      await this.conduces.eliminarConduce(op.id);
      this.toast.success(this.i18n.t('Conduce descartado. Nunca llegó a registrarse en el servidor.'));
      this.navGuard.back('/transporte/conduces-hub');
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo descartar.'));
    } finally {
      this.descartandoLocal.set(false);
    }
  }

  /** AL4 — compartir el PDF (share sheet → WhatsApp). */
  async compartir(): Promise<void> {
    const d = this.detalle();
    if (!d) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para generar el PDF del conduce.'));
      return;
    }
    if (this.generando()) return;
    this.generando.set(true);
    try {
      await this.pdf.compartir(d);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo compartir el conduce.'));
    } finally {
      this.generando.set(false);
    }
  }

  /** EB-17 — imprimir el conduce (paridad con la web). */
  async imprimir(): Promise<void> {
    const d = this.detalle();
    if (!d) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para generar el PDF del conduce.'));
      return;
    }
    if (this.generando()) return;
    this.generando.set(true);
    try {
      await this.pdf.imprimir(d);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo imprimir el conduce.'));
    } finally {
      this.generando.set(false);
    }
  }

  /** AL4 — descargar el PDF al teléfono. */
  async descargar(): Promise<void> {
    const d = this.detalle();
    if (!d) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para generar el PDF del conduce.'));
      return;
    }
    if (this.generando()) return;
    this.generando.set(true);
    try {
      const dest = await this.pdf.descargar(d);
      this.toast.success(this.i18n.t('PDF guardado: {dest}', { dest }));
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo descargar el conduce.'));
    } finally {
      this.generando.set(false);
    }
  }

  /** AT10 — alterna es_prueba del conduce (admin, online). */
  async togglePrueba(): Promise<void> {
    const d = this.detalle();
    if (!d || this.marcandoPrueba()) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cambiar esto.'));
      return;
    }
    const nuevo = !d.es_prueba;
    this.marcandoPrueba.set(true);
    try {
      await this.conduces.marcarConducePrueba(d.id, nuevo);
      this.toast.success(nuevo ? this.i18n.t('Conduce marcado como prueba.') : this.i18n.t('El conduce ya no es de prueba.'));
      await this.load();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo cambiar la marca de prueba.'));
    } finally {
      this.marcandoPrueba.set(false);
    }
  }

  /** AQ10 — abre la advertencia de eliminación. */
  pedirEliminar(): void {
    this.motivoEliminar.set('');
    this.confirmarEliminar.set(true);
  }

  /** AQ10 — confirma: encola el anular_conduce (repone stock + cancela ruta) y sale. */
  async eliminar(): Promise<void> {
    const d = this.detalle();
    if (!d || this.eliminando() || this.motivoEliminarFalta() > 0) return;
    this.eliminando.set(true);
    try {
      await this.conduces.eliminarConduce(d.id, this.motivoEliminar().trim());
      this.confirmarEliminar.set(false);
      this.toast.success(
        this.network.online()
          ? this.i18n.t('Conduce {numero} eliminado. Se repuso su stock.', { numero: d.numero })
          : this.i18n.t('Se eliminará al reconectar. Ya no aparecerá en tus listados.'),
      );
      this.navGuard.back('/transporte/conduces-hub');
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo eliminar el conduce.'));
    } finally {
      this.eliminando.set(false);
    }
  }

  back(): void {
    this.navGuard.back('/transporte/conduces-hub');
  }
}
