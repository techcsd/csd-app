import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { BottomSheet } from '../../shared/ui/bottom-sheet/bottom-sheet';
import { CalendarioService } from '../../core/services/calendario.service';
import { NetworkService } from '../../core/services/network.service';
import { ToastService } from '../../core/services/toast.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { formatFechaRelativa, formatHora } from '../../core/util/fecha';
import { abrirUrlExterna } from '../../core/utils/abrir-url.util';
import { agruparPorDia, CapaCalendario, claveDia, CuentaCalendario, EventoCalendario } from '../../core/models/calendario.model';

type Vista = 'agenda' | 'semana';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/**
 * EK2 — Calendario: Agenda (por defecto en teléfono) y Semana, con capas Google / SGC / Mi agente.
 * Google es un ESPEJO de solo lectura; aquí nada se escribe en Google. Se mantiene al día con
 * realtime sobre el espejo + un refresco cada 60 s mientras la pantalla está abierta.
 */
@Component({
  selector: 'app-calendario',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton, EmptyState, BottomSheet, Icon, TranslatePipe],
  templateUrl: './calendario.html',
  styleUrl: './calendario.scss',
})
export class CalendarioPage implements OnInit, OnDestroy {
  private svc = inject(CalendarioService);
  private red = inject(NetworkService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private location = inject(Location);
  private i18n = inject(I18nService);

  // Emojis del EmptyState (componente compartido): viven en TS, no en la plantilla (guard AW12).
  readonly iconoPreparando = '🛠️';
  readonly iconoSinRed = '📡';
  readonly iconoVacio = '🗓️';

  loading = signal(true);
  sincronizando = signal(false);
  vista = signal<Vista>('agenda');
  eventos = signal<EventoCalendario[]>([]);
  cuenta = signal<CuentaCalendario>({ estado: 'desconocido', ultimo_sync: null });
  noDisponible = signal(false);
  fromCache = signal(false);
  fallo = signal(false);
  capas = signal<Record<CapaCalendario, boolean>>({ google: true, sgc: true, agente: true });
  diaSemana = signal<string>(claveDia(new Date().toISOString()));
  seleccionado = signal<EventoCalendario | null>(null);
  online = this.red.online;

  private unsub: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  visibles = computed(() => this.eventos().filter((e) => this.capas()[e.capa]));
  agenda = computed(() => agruparPorDia(this.visibles()));
  /** Los 7 días de la semana en curso (lun–dom) para la tira de la vista Semana. */
  semana = computed(() => {
    const hoy = new Date();
    const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - ((hoy.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i);
      const clave = claveDia(d.toISOString());
      return { clave, nombre: DIAS[d.getDay()].slice(0, 3), numero: d.getDate(), cuantos: this.visibles().filter((e) => claveDia(e.inicio) === clave).length };
    });
  });
  delDia = computed(() => this.visibles().filter((e) => claveDia(e.inicio) === this.diaSemana()));
  estadoGoogle = computed(() => {
    const c = this.cuenta();
    if (c.estado === 'conectado') return c.ultimo_sync ? `${this.i18n.t('Google conectado · sincronizado')} ${formatFechaRelativa(c.ultimo_sync)}` : this.i18n.t('Google conectado');
    if (c.estado === 'no_empresa') return this.i18n.t('Google no conectado: tu usuario no tiene correo de la empresa.');
    if (c.estado === 'sin_permiso') return this.i18n.t('Google no conectado: falta el permiso de la cuenta.');
    if (c.estado === 'error') return this.i18n.t('Google: hubo un problema al sincronizar. Reintentando.');
    return '';
  });

  ngOnInit(): void {
    void this.cargar();
    this.unsub = this.svc.suscribir(() => void this.cargar(true));
    this.timer = setInterval(() => void this.cargar(true), 60_000);
  }

  ngOnDestroy(): void {
    this.unsub?.();
    if (this.timer) clearInterval(this.timer);
  }

  async cargar(silencioso = false): Promise<void> {
    if (!silencioso) this.loading.set(true);
    const hoy = new Date();
    const desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 7);
    const hasta = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 60);
    const r = await this.svc.eventos(desde, hasta);
    this.noDisponible.set(r.noDisponible);
    this.fromCache.set(r.fromCache);
    this.fallo.set(r.failed);
    if (!r.failed) this.eventos.set(r.eventos);
    if (r.cuenta.estado !== 'desconocido' || !r.fromCache) this.cuenta.set(r.cuenta);
    this.loading.set(false);
  }

  async sincronizar(): Promise<void> {
    if (this.sincronizando()) return;
    this.sincronizando.set(true);
    const ok = await this.svc.sincronizarAhora();
    await this.cargar(true);
    this.sincronizando.set(false);
    this.toast[ok ? 'success' : 'error'](this.i18n.t(ok ? 'Calendario al día.' : 'No pude sincronizar ahora; se actualiza solo cada pocos minutos.'));
  }

  toggleCapa(c: CapaCalendario): void {
    this.capas.update((m) => ({ ...m, [c]: !m[c] }));
  }

  etiquetaDia(clave: string): string {
    const [y, m, d] = clave.split('-').map(Number);
    const f = new Date(y, m - 1, d);
    const hoy = claveDia(new Date().toISOString());
    const man = claveDia(new Date(Date.now() + 86_400_000).toISOString());
    const base = `${DIAS[f.getDay()]} ${d} de ${MESES[m - 1]}`;
    const cap = base.charAt(0).toUpperCase() + base.slice(1);
    return clave === hoy ? `${this.i18n.t('Hoy')} · ${cap}` : clave === man ? `${this.i18n.t('Mañana')} · ${cap}` : cap;
  }

  hora(e: EventoCalendario): string {
    if (e.todo_dia) return this.i18n.t('Todo el día');
    return formatHora(e.inicio);
  }

  abrir(e: EventoCalendario): void {
    if (e.capa === 'google') {
      this.seleccionado.set(e);
      return;
    }
    if (e.ruta) void this.router.navigateByUrl(e.ruta);
    else if (e.capa === 'agente') void this.router.navigate(['/mi-agente']);
    else this.seleccionado.set(e);
  }

  cerrarDetalle(): void {
    this.seleccionado.set(null);
  }

  abrirMeet(url: string): void {
    void abrirUrlExterna(url);
  }

  back(): void {
    this.location.back();
  }
}
