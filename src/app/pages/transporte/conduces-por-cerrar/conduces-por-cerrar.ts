import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { LiveRefreshDirective } from '../../../shared/ui/live-refresh/live-refresh.directive';
import { ConducesService, ConducePorCerrar } from '../../../core/services/conduces.service';
import { NavGuardService } from '../../../core/services/nav-guard.service';
import { NetworkService } from '../../../core/services/network.service';
import { ToastService } from '../../../core/services/toast.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { formatFecha } from '../../../core/util/fecha';
import { motivoCierreValido, MAX_CIERRE_ADMIN, MIN_MOTIVO_CIERRE, MAX_CIERRE_MOMENTO, MIN_MOTIVO_MOMENTO, fechaMomentoValida, motivoMomentoValido } from '../../../core/util/conduce-cierre.util';
import { fechaLocalISO } from '../../../core/util/fecha';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';

/** Filtros por antigüedad (días abierto) → `p_dias_min` de `conduces_por_cerrar`. */
const FILTROS: ReadonlyArray<{ dias: number; label: string }> = [
  { dias: 0, label: 'Todos' },
  { dias: 7, label: '7+ días' },
  { dias: 15, label: '15+ días' },
  { dias: 30, label: '30+ días' },
];

/**
 * EL3.4 — «Conduces por cerrar»: conduces despachados que nadie ha recibido. Inventario y admin la
 * ven (el servidor filtra); SOLO el administrador puede cerrarlos (`cerrar_conduces_administrativo`:
 * motivo obligatorio, todo-o-nada, máx. 200, sin tocar stock). El cierre es una acción de oficina con
 * respuesta inmediata del servidor (si uno ya no está pendiente aborta todo), por eso va en línea y
 * no por el outbox; sin señal el botón avisa en vez de encolar.
 */
@Component({
  selector: 'app-conduces-por-cerrar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton, EmptyState, ConfirmDialog, LiveRefreshDirective, TranslatePipe],
  templateUrl: './conduces-por-cerrar.html',
  styleUrl: './conduces-por-cerrar.scss',
})
export class ConducesPorCerrarPage {
  private conduces = inject(ConducesService);
  private navGuard = inject(NavGuardService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private i18n = inject(I18nService);
  private network = inject(NetworkService);
  private ctx = inject(UserContextService);

  fmtFecha = formatFecha;
  filtros = FILTROS;
  minMotivo = MIN_MOTIVO_CIERRE;
  maxCierre = MAX_CIERRE_ADMIN;

  esAdmin = this.ctx.esAdmin;
  /** EM11.4 — «en su momento» lo puede hacer admin o quien tenga el módulo inventario (igual que el servidor). */
  puedeCerrar = computed(() => this.ctx.esAdmin() || this.ctx.hasModulo('inventario'));
  /** EM11.4 — 'admin' = cierre administrativo de siempre; 'momento' = como entregados en su momento (con fecha real). */
  modo = signal<'admin' | 'momento'>('admin');
  readonly hoy = fechaLocalISO();
  fechaReal = signal('');
  minMotivoMomento = MIN_MOTIVO_MOMENTO;
  loading = signal(true);
  refrescando = signal(false);
  cerrando = signal(false);
  filtro = signal(0);
  lista = signal<ConducePorCerrar[]>([]);
  seleccion = signal<ReadonlySet<string>>(new Set());
  motivo = signal('');
  pidiendoMotivo = signal(false);
  confirmando = signal(false);

  nSel = computed(() => this.seleccion().size);
  motivoOk = computed(() =>
    this.modo() === 'momento'
      ? motivoMomentoValido(this.motivo()) && fechaMomentoValida(this.fechaReal(), this.hoy)
      : motivoCierreValido(this.motivo()),
  );

  constructor() {
    void this.load();
  }

  private async load(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    this.refrescando.set(true);
    try {
      const l = await this.conduces.conducesPorCerrar(this.filtro());
      this.lista.set(l);
      // Lo que ya no está en la lista (otro lo cerró) sale de la selección.
      const ids = new Set(l.map((c) => c.id));
      this.seleccion.set(new Set([...this.seleccion()].filter((id) => ids.has(id))));
    } catch {
      this.toast.error(this.i18n.t('No pudimos cargar los conduces por cerrar.'));
    } finally {
      this.loading.set(false);
      this.refrescando.set(false);
    }
  }

  refrescar(silent = false): void {
    void this.load(silent);
  }

  elegirFiltro(dias: number): void {
    if (this.filtro() === dias) return;
    this.filtro.set(dias);
    void this.load();
  }

  estaSel(id: string): boolean {
    return this.seleccion().has(id);
  }

  alternar(id: string): void {
    const s = new Set(this.seleccion());
    if (s.has(id)) s.delete(id);
    else if (s.size < MAX_CIERRE_ADMIN) s.add(id);
    else this.toast.error(this.i18n.t('Máximo 200 conduces por cierre.'));
    this.seleccion.set(s);
  }

  numero(c: ConducePorCerrar): string {
    return c.codigo || 'CND-' + c.id.slice(0, 8).toUpperCase();
  }

  abrir(c: ConducePorCerrar): void {
    void this.router.navigate(['/transporte/conduce-detalle', c.id], {
      state: { ids: this.lista().map((x) => x.id) },
    });
  }

  pedirMotivo(modo: 'admin' | 'momento' = 'admin'): void {
    if (!this.nSel()) return;
    this.modo.set(modo);
    this.pidiendoMotivo.set(true);
  }

  alEscribirFecha(e: Event): void {
    this.fechaReal.set((e.target as HTMLInputElement).value);
  }

  cancelarMotivo(): void {
    this.pidiendoMotivo.set(false);
    this.confirmando.set(false);
  }

  alEscribirMotivo(e: Event): void {
    this.motivo.set((e.target as HTMLTextAreaElement).value);
  }

  pedirConfirmar(): void {
    if (!this.motivoOk()) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas señal para cerrar conduces. Intenta de nuevo con conexión.'));
      return;
    }
    this.confirmando.set(true);
  }

  async cerrar(): Promise<void> {
    this.confirmando.set(false);
    if (this.cerrando() || !this.motivoOk() || !this.nSel()) return;
    this.cerrando.set(true);
    try {
      const ids = [...this.seleccion()];
      if (this.modo() === 'momento' && ids.length > MAX_CIERRE_MOMENTO) {
        this.toast.error(this.i18n.t('Máximo {n} conduces por cierre.').replace('{n}', String(MAX_CIERRE_MOMENTO)));
        return;
      }
      const n =
        this.modo() === 'momento'
          ? await this.conduces.cerrarEnSuMomento(ids, this.fechaReal(), this.motivo())
          : await this.conduces.cerrarConducesAdministrativo(ids, this.motivo());
      this.toast.success(this.i18n.t('Se cerraron {n} conduces.').replace('{n}', String(n)));
      this.fechaReal.set('');
      this.seleccion.set(new Set());
      this.motivo.set('');
      this.pidiendoMotivo.set(false);
      await this.load(true);
    } catch (e) {
      // Todo-o-nada: el servidor dice cuál conduce ya no estaba pendiente; no se cerró ninguno.
      this.toast.error((e as Error).message || this.i18n.t('No se pudo cerrar. No se cerró ningún conduce.'));
      await this.load(true);
    } finally {
      this.cerrando.set(false);
    }
  }

  back(): void {
    this.navGuard.back('/transporte/conduces-hub');
  }
}
