import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CameraService, CapturedDoc } from '../../../../core/services/camera.service';
import { CotizacionesService } from '../../../../core/services/cotizaciones.service';
import { TecProveedoresService } from '../../../../core/services/tec-proveedores.service';
import { TecProveedorRow } from '../../../../core/models/tec-proveedor.model';
import { calcularSubtotal, emparejarProveedor, montosCuadran } from '../../../../core/util/cotizacion-lectura';
import { IaConsentGate } from '../../../../core/services/ia-consent-gate.service';
import { ToastService } from '../../../../core/services/toast.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { CompraTecSelector } from '../../../../core/models/cotizacion.model';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { MOTION_DIRECTIVES } from '../../../../shared/motion';
import { abrirUrlExterna } from '../../../../core/utils/abrir-url.util';
import { environment } from '../../../../../environments/environment';

/** EH10 — si la IA no responde en este tiempo, se pasa a «llénalo a mano». */
const TOPE_LECTURA_S = 40;

/** EH11 — qué se ve en el campo Proveedor: la lista, la pregunta explícita (nombre leído sin coincidencia) o el texto libre. */
type ProveedorModo = 'lista' | 'pregunta' | 'libre';

/**
 * CZ1/CZ6 — Subir una cotización (foto o PDF), con lectura automática por IA
 * (reusa `leer-cotizacion`, sin cambios) y ligar opcional a una compra
 * tecnológica. Ligar a equipos y corregir renglones queda en la web (DZ-25).
 */
@Component({
  selector: 'app-cotizacion-subir',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './cotizacion-subir.html',
  styleUrl: './cotizacion-subir.scss',
})
export class CotizacionSubirPage {
  private camera = inject(CameraService);
  private service = inject(CotizacionesService);
  private proveedoresSvc = inject(TecProveedoresService);
  private iaGate = inject(IaConsentGate);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private router = inject(Router);

  archivo = signal<CapturedDoc | null>(null);
  leyendo = signal(false);
  leido = signal(false);
  leidoFallo = signal(false);
  guardando = signal(false);
  /** EH10 — segundos transcurridos mientras la IA lee. */
  segundosLeyendo = signal(0);
  private lecturaSeq = 0;
  private lecturaTimer: ReturnType<typeof setInterval> | null = null;
  /** EH11 — ver ProveedorModo. */
  proveedorModo = signal<ProveedorModo>('lista');
  /** Valor del <select>: id del directorio, '__otro' (texto libre) o '' (sin elegir). */
  valorProveedor = computed(() => this.proveedorId() ?? (this.proveedorModo() === 'libre' ? '__otro' : ''));

  // ── Revisión / formulario (prellenado por la lectura, siempre editable) ──
  titulo = signal('');
  proveedor = signal('');
  fecha = signal('');
  moneda = signal<'DOP' | 'USD'>('DOP');
  subtotal = signal<number | null>(null);
  itbis = signal<number | null>(null);
  total = signal<number | null>(null);
  notas = signal('');
  // EG2 — lo que la IA además leyó: texto del documento (editable), número, vigencia, condiciones.
  textoLeido = signal('');
  numero = signal('');
  vigencia = signal('');
  condiciones = signal('');
  // EG3 — proveedor elegido de los existentes (null = solo texto; el servidor intenta emparejar).
  proveedorId = signal<string | null>(null);
  proveedores = signal<TecProveedorRow[]>([]);
  // EG2 — aviso si subtotal + ITBIS no cuadra con el total (±1).
  montosNoCuadran = computed(() => !montosCuadran(this.subtotal(), this.itbis(), this.total()));

  private lecturaCruda: unknown = null;
  private costoUsd: number | null = null;

  comprasTec = signal<CompraTecSelector[]>([]);
  compraSeleccionada = signal<string | null>(null);
  cargandoCompras = signal(false);

  constructor() {
    void this.cargarCompras();
    void this.cargarProveedores();
  }

  private async cargarProveedores(): Promise<void> {
    try {
      this.proveedores.set(await this.proveedoresSvc.buscar(''));
    } catch {
      // sin red / sin permiso: se queda como texto libre (el servidor empareja por nombre)
      this.proveedores.set(await this.proveedoresSvc.leerCache());
    }
  }

  /** EH11 — el <select> de proveedores: uno del directorio, «Otro proveedor…» (texto libre) o sin elegir. */
  alElegirProveedor(valor: string): void {
    if (valor === '__otro') {
      this.proveedorId.set(null);
      this.proveedorModo.set('libre');
      return;
    }
    const p = this.proveedores().find((x) => x.id === valor);
    this.proveedorId.set(p?.id ?? null);
    this.proveedor.set(p?.nombre ?? '');
    this.proveedorModo.set('lista');
  }

  /** EH11 — pregunta explícita, opción 1: en la app no se crean proveedores → se abre la web y la cotización queda «sin registrar». */
  crearProveedorEnWeb(): void {
    this.proveedorModo.set('libre');
    void abrirUrlExterna(`${environment.webUrl}/tecnologia/proveedores`);
  }
  /** EH11 — pregunta explícita, opción 2. */
  elegirOtroDeLaLista(): void {
    this.proveedor.set('');
    this.proveedorId.set(null);
    this.proveedorModo.set('lista');
  }
  /** EH11 — pregunta explícita, opción 3. */
  escribirNombreLibre(): void {
    this.proveedorModo.set('libre');
  }

  private async cargarCompras(): Promise<void> {
    this.cargandoCompras.set(true);
    try {
      this.comprasTec.set(await this.service.listarComprasTec());
    } finally {
      this.cargandoCompras.set(false);
    }
  }

  async tomarFoto(): Promise<void> {
    const doc = await this.camera.takeDocumentPhoto();
    if (!doc) return;
    this.archivo.set(doc);
    await this.leer(doc);
  }

  async elegirArchivo(): Promise<void> {
    const doc = await this.camera.pickDocument();
    if (!doc) return;
    this.archivo.set(doc);
    await this.leer(doc);
  }

  /** EH10 — «Cancelar y llenar a mano»: se descarta lo que llegue después. */
  cancelarLectura(): void {
    this.lecturaSeq++;
    this.pararReloj();
    this.leyendo.set(false);
    this.leidoFallo.set(true);
    if (!this.titulo().trim()) this.titulo.set(this.archivo()?.nombre ?? '');
  }

  private pararReloj(): void {
    if (this.lecturaTimer) clearInterval(this.lecturaTimer);
    this.lecturaTimer = null;
  }

  private async leer(doc: CapturedDoc): Promise<void> {
    if (!(await this.iaGate.pedir())) return; // CI10 — consentimiento de IA
    const seq = ++this.lecturaSeq;
    this.leyendo.set(true);
    this.leidoFallo.set(false);
    this.segundosLeyendo.set(0);
    this.pararReloj();
    this.lecturaTimer = setInterval(() => {
      this.segundosLeyendo.update((n) => n + 1);
      if (this.segundosLeyendo() >= TOPE_LECTURA_S && seq === this.lecturaSeq) this.cancelarLectura(); // EH10 — a los 40 s: a mano
    }, 1000);
    try {
      const mime = doc.esImagen ? 'image/jpeg' : 'application/pdf';
      const res = await this.service.leerCotizacion(doc.blob, mime);
      if (seq !== this.lecturaSeq) return; // cancelada o vencida
      if (res.ok && res.lectura) {
        const l = res.lectura;
        this.proveedor.set(l.proveedor ?? '');
        // EG3 — si el nombre leído empareja con UN proveedor existente, queda elegido.
        const coincide = emparejarProveedor(l.proveedor, this.proveedores());
        this.proveedorId.set(coincide?.id ?? null);
        // EH11 — nombre leído SIN coincidencia: pregunta explícita (no se da por sentado que hay que crearlo).
        this.proveedorModo.set(coincide || !(l.proveedor ?? '').trim() ? 'lista' : 'pregunta');
        this.fecha.set(l.fecha ?? '');
        if (l.moneda === 'USD' || l.moneda === 'DOP') this.moneda.set(l.moneda);
        this.itbis.set(l.itbis ?? null);
        this.total.set(l.total ?? null);
        // EG2 — subtotal: el leído → total − ITBIS → suma de renglones.
        this.subtotal.set(calcularSubtotal(l));
        // EG2 — título de la IA (no el nombre del archivo); número, vigencia, condiciones (→ Notas) y texto.
        if (!this.titulo().trim()) this.titulo.set(l.titulo?.trim() || l.proveedor || doc.nombre);
        this.numero.set(l.numero ?? '');
        this.vigencia.set(l.vigencia ?? '');
        this.condiciones.set(l.condiciones ?? '');
        if (l.condiciones && !this.notas().trim()) this.notas.set(l.condiciones);
        this.textoLeido.set(l.texto_detalle ?? '');
        this.lecturaCruda = l;
        this.costoUsd = res.costo_usd ?? null;
        this.leido.set(true);
      } else {
        this.leidoFallo.set(true);
        if (!this.titulo().trim()) this.titulo.set(doc.nombre);
      }
    } finally {
      if (seq === this.lecturaSeq) {
        this.pararReloj();
        this.leyendo.set(false);
      }
    }
  }

  async guardar(): Promise<void> {
    // EH11 — no se guarda sin resolver el proveedor.
    if (this.proveedorModo() === 'pregunta') {
      this.toast.error(this.i18n.t('Elige qué hacer con el proveedor que leyó la IA.'));
      return;
    }
    if (this.proveedorModo() === 'lista' && !this.proveedorId() && this.proveedores().length) {
      this.toast.error(this.i18n.t('Elige un proveedor de la lista o «Otro proveedor…».'));
      return;
    }
    if (this.proveedorModo() === 'libre' && !this.proveedorId() && !this.proveedor().trim()) {
      this.toast.error(this.i18n.t('Escribe el nombre del proveedor.'));
      return;
    }
    const t = this.titulo().trim() || this.proveedor().trim();
    if (!t) {
      this.toast.error(this.i18n.t('Escribe al menos el proveedor o un título.'));
      return;
    }
    this.guardando.set(true);
    try {
      const doc = this.archivo();
      await this.service.crear({
        titulo: t,
        proveedor: this.proveedor().trim() || null,
        fecha: this.fecha() || null,
        moneda: this.moneda(),
        subtotal: this.subtotal(),
        itbis: this.itbis(),
        total: this.total(),
        notas: this.notas().trim() || null,
        lectura: this.lecturaCruda,
        lectura_costo_usd: this.costoUsd,
        archivo: doc ? { blob: doc.blob, nombre: doc.nombre } : null,
        compraId: this.compraSeleccionada(),
        proveedorId: this.proveedorId(),
        detalleTexto: this.textoLeido().trim() || null,
        numero: this.numero().trim() || null,
        vigencia: this.vigencia().trim() || null,
        condiciones: this.condiciones().trim() || null,
      });
      this.toast.success(this.i18n.t('Cotización guardada.'));
      void this.router.navigate(['/tecnologia/cotizaciones']);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo guardar la cotización.'));
    } finally {
      this.guardando.set(false);
    }
  }

  cancelar(): void {
    void this.router.navigate(['/tecnologia/cotizaciones']);
  }
}
