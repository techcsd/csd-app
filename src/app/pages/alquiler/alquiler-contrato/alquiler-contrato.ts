import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { UserContextService } from '../../../core/services/user-context.service';
import { SessionService } from '../../../core/services/session.service';
import { PhotoViewerService } from '../../../shared/ui/photo-viewer/photo-viewer.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AlquilerLectura, AlquilerPendiente, AlquilerService } from '../../../core/services/alquiler.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlquilerContratoApp, AlquilerDia } from '../../../core/models/alquiler.model';
import { esOperador, esSupervisor, etiquetaMomento, faltaFoto, fechaLocalISO, fmtHoras, horasDelDia, momentoSugerido, MOMENTOS_LECTURA } from '../../../core/util/alquiler.util';
import { formatFecha } from '../../../core/util/fecha';
import { MOTION_DIRECTIVES } from '../../../shared/motion';

/** Un día del historial ya resuelto para pintarlo. */
interface FilaDia {
  dia: AlquilerDia;
  porEnviar: boolean;
  falta: boolean;
  confirmable: boolean;
  confirmado: boolean;
}

/**
 * EM10 — una máquina alquilada: reportar el día, historial con su estado (Por revisar / Aprobado / Devuelto con la nota),
 * combustible y, para el supervisor del cliente, «Confirmo lo reportado».
 */
@Component({
  selector: 'app-alquiler-contrato',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton, EmptyState, ConfirmDialog, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './alquiler-contrato.html',
  styleUrl: './alquiler-contrato.scss',
})
export class AlquilerContratoPage {
  private svc = inject(AlquilerService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private visor = inject(PhotoViewerService);
  private ctx = inject(UserContextService);
  private session = inject(SessionService);

  private id = this.route.snapshot.paramMap.get('id') ?? '';
  contrato = signal<AlquilerContratoApp | null>(null);
  dias = signal<AlquilerDia[]>([]);
  completo = signal(false);
  pendientes = signal<AlquilerPendiente[]>([]);
  cargando = signal(true);
  confirmando = signal<string | null>(null);
  fmtFecha = formatFecha;
  fmtHoras = fmtHoras;
  hoy = fechaLocalISO();
  momentos = MOMENTOS_LECTURA;
  etiquetaMomento = etiquetaMomento;
  lecturas = signal<AlquilerLectura[]>([]);
  horasHoy = computed(() => horasDelDia(this.lecturas()));
  sugerido = computed(() => momentoSugerido(this.lecturas().length ? this.lecturas()[this.lecturas().length - 1].momento : null));
  fmtHora = (iso: string): string => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  /** La persona externa con UNA sola máquina entra directo aquí: no hay lista a la que volver, hay «Salir». */
  soloEsta = computed(() => this.ctx.esAlquilerExterno() && this.svc.contratos().length <= 1);
  confirmarSalir = signal(false);

  puedeReportar = computed(() => {
    const c = this.contrato();
    return !!c && esOperador(c, this.svc.esGestor);
  });
  esSupervisor = computed(() => {
    const c = this.contrato();
    return !!c && esSupervisor(c);
  });
  /** Hoy ya tiene reporte (enviado o en cola): el botón principal pasa a «Corregir hoy». */
  hoyListo = computed(
    () => this.dias().some((d) => d.fecha === this.hoy) || this.pendientes().some((p) => p.tipo === 'reporte' && p.fecha === this.hoy),
  );

  filas = computed<FilaDia[]>(() => {
    const enCola = new Set(this.pendientes().filter((p) => p.tipo === 'reporte').map((p) => p.fecha));
    const sup = this.esSupervisor();
    const dias = [...this.dias()];
    // Un día solo en cola (aún sin servidor) también se lista, como «Por enviar».
    for (const f of enCola) {
      if (!dias.some((d) => d.fecha === f)) {
        dias.push({ id: 'cola-' + f, fecha: f, estado: 'por_revisar', horas: null, nota_revision: null, talonario_foto_path: null });
      }
    }
    return dias
      .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
      .map((dia) => {
        const porEnviar = enCola.has(dia.fecha);
        const confirmado = !!dia.confirmado_en;
        return {
          dia,
          porEnviar,
          falta: !porEnviar && faltaFoto(dia),
          confirmado,
          confirmable: sup && !porEnviar && dia.estado === 'por_revisar' && !confirmado,
        };
      });
  });

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      if (!this.svc.contratos().length) await this.svc.cargar();
      const c = this.svc.contrato(this.id);
      this.contrato.set(c);
      if (c) {
        const r = await this.svc.reportes(c);
        this.dias.set(r.dias);
        this.completo.set(r.completo);
        this.pendientes.set(await this.svc.pendientes(c.id));
        this.lecturas.set(await this.svc.lecturasDeHoy(c.id, this.hoy));
      }
    } finally {
      this.cargando.set(false);
    }
  }

  back(): void {
    this.location.back();
  }

  async salir(): Promise<void> {
    this.confirmarSalir.set(false);
    await this.session.logout();
    await this.router.navigate(['/auth/login']);
  }

  /** EM10f — un motivo = una foto del horómetro. */
  registrar(momento: string): void {
    void this.router.navigate(['/alquiler', this.id, 'lectura'], { queryParams: { m: momento } });
  }

  combustible(): void {
    void this.router.navigate(['/alquiler', this.id, 'combustible']);
  }

  async confirmar(f: FilaDia): Promise<void> {
    const c = this.contrato();
    if (!c || this.confirmando()) return;
    this.confirmando.set(f.dia.id);
    try {
      await this.svc.confirmar(f.dia.id, c.id, f.dia.fecha);
      // Se marca ya en pantalla; el servidor lo recibe por el outbox (con o sin señal).
      this.dias.update((l) => l.map((d) => (d.id === f.dia.id ? { ...d, confirmado_en: new Date().toISOString() } : d)));
      this.toast.success(this.i18n.t('Listo, confirmaste lo reportado.'));
    } catch {
      this.toast.error(this.i18n.t('No se pudo guardar. Inténtalo de nuevo.'));
    } finally {
      this.confirmando.set(null);
    }
  }

  async verTalonario(f: FilaDia): Promise<void> {
    const path = f.dia.talonario_foto_path;
    if (!path) return;
    const url = await this.svc.fotoUrl(path);
    if (url) this.visor.open(url);
    else this.toast.error(this.i18n.t('No pudimos abrir la foto. Revisa tu señal.'));
  }
}
