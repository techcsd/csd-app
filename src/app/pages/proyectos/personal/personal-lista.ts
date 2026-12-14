import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { SyncBar } from '../../../shared/components/sync-bar/sync-bar';
import { CollapsibleSelect } from '../../../shared/ui/collapsible-select/collapsible-select';
import { LiveRefreshDirective } from '../../../shared/ui/live-refresh/live-refresh.directive';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { PersonalObraService } from '../../../core/services/personal-obra.service';
import { ExportService, ExportDoc } from '../../../core/services/export.service';
import { Cargo, NACIONALIDADES, NACIONALIDAD_LABEL, CUADRILLAS, ASEGURAMIENTO, ASEGURAMIENTO_LABEL, ESTADO_LABEL, PersonalObra } from '../../../core/models/personal-obra.model';
import { humanizeError } from '../../../shared/util/friendly-error.util';
import { formatFechaHumana } from '../../../core/util/fecha';
import { MOTION_DIRECTIVES } from '../../../shared/motion';

/** AR1 (app) — Consulta del personal de obra: conteos + buscador + filtros + rows. */
@Component({
  selector: 'app-personal-lista',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, EmptyState, SyncBar, CollapsibleSelect, LiveRefreshDirective, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './personal-lista.html',
  styleUrl: './personal-lista.scss',
})
export class PersonalListaPage {
  private service = inject(PersonalObraService);
  private ctx = inject(UserContextService);
  private router = inject(Router);
  private location = inject(Location);
  private i18n = inject(I18nService);
  private exportSvc = inject(ExportService);

  readonly nacionalidades = NACIONALIDADES;
  readonly nacionalidadLabel = NACIONALIDAD_LABEL;
  /** CE11 — fecha + hora legible (es-DO) para la fila (created_at es timestamp). */
  readonly fmtFecha = formatFechaHumana;
  readonly cuadrillas = CUADRILLAS; // AV4
  readonly aseguramientos = ASEGURAMIENTO; // AV4
  readonly aseguramientoLabel = ASEGURAMIENTO_LABEL; // AV4

  /** CP1 — glifos desde TS (guarda AW12/no-ai-tropes: nada de emoji literal nuevo en la plantilla). */
  readonly glyphContrato = '📄';
  readonly glyphFoto = '🖼️';
  readonly glyphLevantamiento = '📋'; // DB3
  readonly glyphExcel = '📊'; // DB1

  loading = signal(true);
  error = signal('');
  personal = signal<PersonalObra[]>([]);
  obras = signal<{ id: string; nombre: string }[]>([]);
  cargos = signal<Cargo[]>([]);

  q = signal('');
  filObra = signal('');
  filCargo = signal('');
  filNacionalidad = signal('');
  filEstado = signal<'activo' | 'inactivo' | ''>('activo');
  filCuadrilla = signal(''); // AV4
  filAseguramiento = signal(''); // AV4
  mostrarFiltros = signal(false);
  /** ED4 — personas con veto vigente activas en mis obras. */
  vetados = this.service.vetados;
  esVetado = (id: string) => !!this.service.vetadoDe(id);
  /** CE1/CP1 — "Mi personal hoy": filtro rápido de pendientes. */
  filPendiente = signal<'' | 'sin_carnet' | 'sin_asegurar' | 'sin_contrato' | 'sin_foto'>('');

  obraOptions = computed(() => [{ id: '', label: this.i18n.t('Todas las obras') }, ...this.obras().map((o) => ({ id: o.id, label: o.nombre }))]);
  cargoOptions = computed(() => [{ id: '', label: this.i18n.t('Todos los cargos') }, ...this.cargos().map((c) => ({ id: c.id, label: c.nombre }))]);
  cuadrillaOptions = computed(() => [{ id: '', label: this.i18n.t('Todas las cuadrillas') }, ...this.cuadrillas.map((c) => ({ id: c.value, label: this.i18n.t(c.label) }))]); // AV4
  aseguramientoOptions = computed(() => [{ id: '', label: this.i18n.t('Todos') }, ...this.aseguramientos.map((a) => ({ id: a.value, label: this.i18n.t(a.label) }))]); // AV4

  /** AV4 — icono de semáforo del aseguramiento (verde/rojo/gris) para la fila. */
  aseguramientoIcono(p: PersonalObra): string {
    return this.aseguramientos.find((a) => a.value === (p.aseguramiento_estado ?? 'desconocido'))?.icon ?? '⚪';
  }

  /**
   * AZ3 — ¿esta sesión puede ver registros de prueba? Admin (QA) o el PROPIO usuario
   * de prueba (el capataz test vive en su obra test y debe ver su propio personal —
   * si no, su lista sale "vacía" cuando en realidad está oculto). El banner AY7 ya
   * avisa que la sesión es de prueba.
   */
  puedeVerPrueba = computed(() => this.ctx.esAdmin() || this.ctx.esPrueba());
  /** EI6 — interruptor "Ver prueba" (visible para quien puede verla; por defecto, activo). */
  verPruebaOn = signal(true);
  private verPrueba = computed(() => this.puedeVerPrueba() && this.verPruebaOn());
  /** Oculta datos de prueba salvo a admin o a la propia sesión de prueba. */
  private visibles = computed(() => this.personal().filter((p) => this.verPrueba() || !p.es_prueba));

  /**
   * AZ3 — vacío ≠ oculto ≠ error: cuántos registros EXISTEN pero están ocultos SOLO
   * por el filtro de datos de prueba (para que el estado vacío diga la verdad).
   */
  ocultosPrueba = computed(() => (this.verPrueba() ? 0 : this.personal().filter((p) => p.es_prueba).length));
  /** Causa del estado vacío (se evalúa cuando `filtrados()` está vacío). */
  motivoVacio = computed<'filtros' | 'todos_prueba' | 'sin_datos'>(() => {
    if (this.visibles().length > 0) return 'filtros'; // hay visibles, pero los filtros los excluyen
    if (this.ocultosPrueba() > 0) return 'todos_prueba'; // todo lo que existe es de prueba y está oculto
    return 'sin_datos';
  });

  /** CE1/CP1 — contadores de pendientes sobre lo visible (activos) para el ingeniero. */
  pendientes = computed(() => {
    const act = this.visibles().filter((p) => p.estado === 'activo');
    return {
      sinCarnet: act.filter((p) => !p.carnet_numero).length,
      sinAsegurar: act.filter((p) => (p.aseguramiento_estado ?? 'desconocido') !== 'asegurado').length,
      sinContrato: act.filter((p) => !p.tiene_contrato).length,
      sinFoto: act.filter((p) => !p.tiene_foto_persona).length,
    };
  });

  /** CP1 — "Expedientes completos N de M": las 4 cosas presentes a la vez (sobre activos). */
  progreso = computed(() => {
    const act = this.visibles().filter((p) => p.estado === 'activo');
    const completos = act.filter(
      (p) => !!p.carnet_numero && (p.aseguramiento_estado ?? 'desconocido') === 'asegurado' && !!p.tiene_contrato && !!p.tiene_foto_persona,
    ).length;
    return { completos, total: act.length, pct: act.length ? Math.round((completos / act.length) * 100) : 0 };
  });

  /** CP1 — chips "Le falta" de una fila (vacío = expediente completo). */
  faltantes(p: PersonalObra): string[] {
    const out: string[] = [];
    if (!p.carnet_numero) out.push(this.i18n.t('Carnet'));
    if ((p.aseguramiento_estado ?? 'desconocido') !== 'asegurado') out.push(this.i18n.t('Seguro'));
    if (!p.tiene_contrato) out.push(this.i18n.t('Contrato'));
    if (!p.tiene_foto_persona) out.push(this.i18n.t('Foto'));
    return out;
  }

  filtrados = computed(() => {
    const cargo = this.filCargo();
    const nac = this.filNacionalidad();
    const est = this.filEstado();
    const obra = this.filObra();
    const cuad = this.filCuadrilla(); // AV4
    const aseg = this.filAseguramiento(); // AV4
    const pend = this.filPendiente(); // CE1
    const term = this.q().trim().toLowerCase();
    return this.visibles().filter((p) => {
      if (obra && p.proyecto_id !== obra) return false;
      if (cargo && p.cargo_id !== cargo) return false;
      if (nac && p.nacionalidad !== nac) return false;
      // EI6 — con texto, un vetado que coincide sale aunque el filtro sea «Activos».
      if (est && p.estado !== est && !(term && this.esVetado(p.id))) return false;
      if (cuad && (p.cuadrilla ?? '') !== cuad) return false; // AV4
      if (aseg && (p.aseguramiento_estado ?? 'desconocido') !== aseg) return false; // AV4
      // CE1/CP1 — pendientes (solo sobre activos).
      if (pend === 'sin_carnet' && (p.estado !== 'activo' || !!p.carnet_numero)) return false;
      if (pend === 'sin_asegurar' && (p.estado !== 'activo' || (p.aseguramiento_estado ?? 'desconocido') === 'asegurado')) return false;
      if (pend === 'sin_contrato' && (p.estado !== 'activo' || !!p.tiene_contrato)) return false;
      if (pend === 'sin_foto' && (p.estado !== 'activo' || !!p.tiene_foto_persona)) return false;
      if (term) {
        const hay = `${p.nombre} ${p.apellido ?? ''} ${p.documento_numero ?? ''} ${p.cargo?.nombre ?? ''} ${p.carnet_numero ?? ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  });

  /**
   * EI6 — coincidencias de la búsqueda que existen pero están ESCONDIDAS por algún filtro
   * (estado, obra, cargo…) o por el filtro de prueba. Evita el "no aparece" silencioso.
   */
  coincidenciasOcultas = computed(() => {
    const term = this.q().trim().toLowerCase();
    if (!term) return [] as { p: PersonalObra; motivo: string; accionable: boolean }[];
    const visibles = new Set(this.filtrados().map((p) => p.id));
    const out: { p: PersonalObra; motivo: string; accionable: boolean }[] = [];
    for (const p of this.personal()) {
      if (visibles.has(p.id)) continue;
      const hay = `${p.nombre} ${p.apellido ?? ''} ${p.documento_numero ?? ''} ${p.cargo?.nombre ?? ''} ${p.carnet_numero ?? ''}`.toLowerCase();
      if (!hay.includes(term)) continue;
      if (p.es_prueba && !this.verPrueba()) {
        out.push({
          p,
          motivo: this.puedeVerPrueba() ? this.i18n.t('Es un registro de prueba (oculto)') : this.i18n.t('Es un registro de prueba y tu sesión no los muestra'),
          accionable: this.puedeVerPrueba(),
        });
      } else if (p.estado === 'inactivo' && this.filEstado() === 'activo') {
        out.push({ p, motivo: this.i18n.t('Está inactivo'), accionable: true });
      } else {
        out.push({ p, motivo: this.i18n.t('Otro filtro lo oculta (obra, cargo, nacionalidad…)'), accionable: true });
      }
    }
    return out.slice(0, 5);
  });

  /** EI6 — «Mostrar coincidencia»: quita los filtros que la esconden y muestra la persona. */
  mostrarCoincidencias(): void {
    this.filEstado.set('');
    this.filObra.set('');
    this.filCargo.set('');
    this.filNacionalidad.set('');
    this.filCuadrilla.set('');
    this.filAseguramiento.set('');
    this.filPendiente.set('');
    if (this.puedeVerPrueba()) this.verPruebaOn.set(true);
  }

  /** Conteos rápidos (espejo de la web) sobre lo visible+filtrado. */
  conteos = computed(() => {
    const list = this.filtrados();
    const porCargo = new Map<string, number>();
    const porNac = new Map<string, number>();
    for (const p of list) {
      const c = p.cargo?.nombre ?? this.i18n.t('Sin cargo');
      porCargo.set(c, (porCargo.get(c) ?? 0) + 1);
      const n = this.i18n.t(this.nacionalidadLabel[p.nacionalidad] ?? p.nacionalidad);
      porNac.set(n, (porNac.get(n) ?? 0) + 1);
    }
    return {
      total: list.length,
      porCargo: [...porCargo.entries()].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v),
      porNacionalidad: [...porNac.entries()].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v),
    };
  });

  puedeRegistrar = computed(
    () =>
      this.ctx.esAdmin() ||
      this.ctx.hasModulo('proyectos') ||
      this.ctx.hasModulo('rrhh') ||
      this.ctx.hasModulo('direccion') ||
      this.ctx.puedeOperarSubmodulo('proyectos.personal') ||
      this.ctx.puedeVerObra(),
  );

  constructor() {
    void this.cargar();
  }

  async cargar(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    this.error.set('');
    try {
      const [personal, obras, cargos] = await Promise.all([
        this.service.listar(),
        this.service.getObras().catch(() => [] as { id: string; nombre: string }[]),
        this.service.getCargos().catch(() => [] as Cargo[]),
      ]);
      this.personal.set(personal);
      this.obras.set(obras);
      this.cargos.set(cargos);
      void this.service.cargarVetados(null); // ED4 — insignias + tarjeta de vetados
    } catch (e: unknown) {
      this.error.set(e instanceof Error ? humanizeError(e).mensaje : this.i18n.t('No se pudo cargar el personal.'));
    } finally {
      this.loading.set(false);
    }
  }

  refrescar(silent = false): void {
    void this.cargar(silent);
  }

  toggleFiltros(): void {
    this.mostrarFiltros.update((v) => !v);
  }

  limpiarFiltros(): void {
    this.filObra.set('');
    this.filCargo.set('');
    this.filNacionalidad.set('');
    this.filEstado.set('activo');
    this.filCuadrilla.set(''); // AV4
    this.filAseguramiento.set(''); // AV4
    this.filPendiente.set(''); // CE1
    this.q.set('');
  }

  /** CE1/CP1 — alterna un filtro de pendientes (toca de nuevo para quitarlo). */
  togglePendiente(p: 'sin_carnet' | 'sin_asegurar' | 'sin_contrato' | 'sin_foto'): void {
    this.filPendiente.update((cur) => (cur === p ? '' : p));
  }

  registrar(): void {
    void this.router.navigate(['/proyectos/personal/registrar'], {
      queryParams: this.filObra() ? { obra: this.filObra() } : {},
    });
  }

  /** DB3 — abre "Levantamiento de hoy" para la obra filtrada (o la activa del usuario). */
  readonly glyphPase = '🎫'; // EI3
  paseLista(): void {
    void this.router.navigate(['/proyectos/personal/pase-lista'], {
      queryParams: this.filObra() ? { obra: this.filObra() } : {},
    });
  }

  levantamiento(): void {
    void this.router.navigate(['/proyectos/personal/levantamiento'], {
      queryParams: this.filObra() ? { obra: this.filObra() } : {},
    });
  }

  /** DB1 — exporta la lista YA filtrada (misma data en pantalla, sin pedir nada nuevo). */
  descargarExcel(): void {
    const rows = this.filtrados().map((p) => [
      p.nombre,
      p.apellido ?? '',
      p.cargo?.nombre ?? '',
      this.i18n.t(this.nacionalidadLabel[p.nacionalidad] ?? p.nacionalidad),
      this.i18n.t(ESTADO_LABEL[p.estado] ?? p.estado),
      p.documento_numero ?? '',
      this.fmtFecha(p.created_at),
    ]);
    const doc: ExportDoc = {
      title: this.i18n.t('Personal de obra'),
      filenameBase: 'personal-obra',
      meta: this.filObra() ? [{ label: this.i18n.t('Obra'), value: this.obraOptions().find((o) => o.id === this.filObra())?.label ?? '' }] : [],
      table: {
        columns: [
          this.i18n.t('Nombre'),
          this.i18n.t('Apellido'),
          this.i18n.t('Cargo'),
          this.i18n.t('Nacionalidad'),
          this.i18n.t('Estado'),
          this.i18n.t('Documento'),
          this.i18n.t('Registrado'),
        ],
        rows,
      },
    };
    void this.exportSvc.share(doc, 'excel');
  }

  abrir(p: PersonalObra): void {
    void this.router.navigate(['/proyectos/personal', p.id]);
  }

  back(): void {
    this.location.back();
  }
}
