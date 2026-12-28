import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { VehiculosService } from '../../../core/services/vehiculos.service';
import { MantenimientoItem } from '../../../core/services/mantenimientos.service';
import { VehiculoDetalle } from '../../../core/models/transporte.model';
import { cierreExigeLectura, intervaloMantenimiento, objetivoValido } from '../../../core/util/mantenimiento';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MantenimientosService } from '../../../core/services/mantenimientos.service';
import { NetworkService } from '../../../core/services/network.service';
import { ToastService } from '../../../core/services/toast.service';
import { CapturedPhoto } from '../../../core/services/camera.service';
import { PhotoSlot } from '../../../shared/ui/photo-slot/photo-slot';
import { KmInput } from '../../../shared/ui/km-input/km-input';
import { TallerPicker, TallerSel } from '../../../shared/ui/taller-picker/taller-picker';
import { MOTION_DIRECTIVES } from '../../../shared/motion';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/services/motion.service';
import { ProveedorFlota } from '../../../core/services/mantenimientos.service';

const MAX_FOTOS = 2;

/**
 * AG9 — cierre de un mantenimiento desde la app: costo, taller/proveedor, notas y
 * evidencia (factura/foto). Se encola en el outbox → completar_mantenimiento_app.
 */
@Component({
  selector: 'app-mantenimiento-cierre',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PhotoSlot, KmInput, TallerPicker, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './mantenimiento-cierre.html',
  styleUrl: './mantenimiento-cierre.scss',
})
export class MantenimientoCierrePage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private mantenimientos = inject(MantenimientosService);
  private network = inject(NetworkService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private motion = inject(MotionService);
  private vehiculos = inject(VehiculosService);

  readonly slots = Array.from({ length: MAX_FOTOS }, (_, i) => i);

  vehiculoId = '';
  mantenimientoId = '';
  km = signal<number | null>(null);
  /** EN2-d — «Próximo mantenimiento a los», opcional. */
  proximo = signal<number | null>(null);
  private vehDetalle = signal<VehiculoDetalle | null>(null);
  private mant = signal<MantenimientoItem | null>(null);
  esHoras = computed(() => this.vehDetalle()?.medida_uso === 'horas');
  unidad = computed(() => (this.esHoras() ? 'h' : 'km'));
  /** EN1-b — preventivo (o que lo incluye): la lectura es obligatoria. */
  exigeLectura = computed(() => cierreExigeLectura(this.mant()));
  costo = signal<number | null>(null);
  proveedor = signal(''); // CH2 — nombre del taller (del maestro o libre)
  tallerId = signal<string | null>(null); // CH2 — id del maestro (no lo consume el cierre aún)
  notas = signal('');
  fotos = signal<Record<number, CapturedPhoto>>({});
  guardando = signal(false);
  talleres = signal<ProveedorFlota[]>([]); // CH2 — lista cacheada

  constructor() {
    this.vehiculoId = this.route.snapshot.paramMap.get('vehiculoId') ?? '';
    this.mantenimientoId = this.route.snapshot.paramMap.get('id') ?? '';
    void this.loadTalleres();
    void this.loadContexto();
  }

  /** Vehículo (unidad, intervalo) y ficha (tipo); ambos salen de caché sin señal. */
  private async loadContexto(): Promise<void> {
    const [v, lista] = await Promise.all([
      this.vehiculos.getVehiculoDetalle(this.vehiculoId).catch(() => null),
      this.mantenimientos.mantenimientosPorVehiculo(this.vehiculoId).catch(() => []),
    ]);
    this.vehDetalle.set(v);
    this.mant.set(lista.find((m) => m.id === this.mantenimientoId) ?? null);
  }

  private async loadTalleres(): Promise<void> {
    try {
      this.talleres.set(await this.mantenimientos.talleresYProveedores());
    } catch {
      this.talleres.set([]);
    }
  }

  /** CH2 — el picker eligió un taller del maestro o escribió uno libre. El cierre
   *  (completar_mantenimiento_app) guarda el NOMBRE; el id queda para una próxima ronda. */
  onTallerChanged(sel: TallerSel): void {
    this.tallerId.set(sel.id);
    this.proveedor.set(sel.nombre ?? '');
  }

  onFoto(idx: number, photo: CapturedPhoto): void {
    this.fotos.update((f) => ({ ...f, [idx]: photo }));
  }
  onFotoCleared(idx: number): void {
    this.fotos.update((f) => {
      const next = { ...f };
      delete next[idx];
      return next;
    });
  }

  /** EN1-d — «Próximo mantenimiento: X km (faltan Y)». */
  private textoProximo(km: number | null, anotado: number | null): string | null {
    const v = this.vehDetalle();
    if (!v || km == null || !this.exigeLectura()) return null;
    const x = anotado ?? km + intervaloMantenimiento(v);
    const faltan = x - Math.max(km, v.kilometraje ?? 0);
    return this.i18n.t('Próximo mantenimiento: {x} {u} (faltan {y}).', { x, u: this.unidad(), y: faltan });
  }

  back(): void {
    void this.router.navigate(['/transporte/mantenimientos', this.vehiculoId]);
  }

  async confirmar(): Promise<void> {
    if (this.guardando()) return;
    const km = this.km() == null ? null : Math.round(this.km()!); // p_km es entero
    if (this.exigeLectura() && !(km! > 0)) {
      this.toast.error(this.i18n.t(this.esHoras() ? 'Escribe las horas de la máquina para cerrar.' : 'Escribe el kilometraje para cerrar.'));
      return;
    }
    const proximo = this.exigeLectura() && this.proximo() != null ? Math.round(this.proximo()!) : null;
    if (!objetivoValido(proximo, km)) {
      this.toast.error(this.i18n.t('El próximo mantenimiento debe ser mayor que la lectura de este trabajo.'));
      return;
    }
    this.guardando.set(true);
    try {
      const fotosMap = this.fotos();
      const fotos = this.slots.map((i) => fotosMap[i]?.blob).filter((b): b is Blob => !!b);
      // QA-23 — el costo no puede ser negativo (clamp a >= 0; vacío = null).
      const costo = this.costo() != null ? Math.max(0, this.costo()!) : null;
      await this.mantenimientos.enqueueCierre({
        id: this.mantenimientoId,
        vehiculoId: this.vehiculoId,
        km,
        proximo,
        porHoras: this.esHoras(),
        costo,
        proveedor: this.proveedor().trim() || null,
        notas: this.notas().trim() || null,
        fotos,
        placa: '',
      });
      const cerrado = this.i18n.t(
        this.network.online() ? 'Mantenimiento cerrado.' : 'Guardado. Se cerrará cuando tengas señal.',
      );
      this.toast.success([cerrado, this.textoProximo(km, proximo)].filter(Boolean).join(' '));
      // CL2 F4 — momento mediano "mantenimiento" (la llave gira); corre igual offline
      // (aviso local; el cierre ya quedó encolado en el outbox).
      this.motion.momento('mantenimiento');
      this.back();
    } catch {
      this.toast.error(this.i18n.t('No se pudo cerrar el mantenimiento. Intenta de nuevo.'));
    } finally {
      this.guardando.set(false);
    }
  }
}
