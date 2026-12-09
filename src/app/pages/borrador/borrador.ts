import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ClaudeConectorService } from '../../core/services/claude-conector.service';
import { ToastService } from '../../core/services/toast.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { MOTION_DIRECTIVES } from '../../shared/motion';
import { ClaudeBorrador, ClaudeBorradorDetalleLinea } from '../../core/models/claude-conector.model';
import { formatFechaRelativa } from '../../core/util/fecha';

/** Título legible por `tool` (igual mapeo que `borrador-claude.ts` de la web, AU1). */
const TITULO_POR_TOOL: Record<string, string> = {
  proponer_tarea: 'Borrador de tarea',
  proponer_requisicion: 'Borrador de requisición',
  proponer_conduce: 'Borrador de conduce',
  proponer_ruta: 'Borrador de ruta de transporte',
  // EB — paridad con la web (`borrador-claude.ts`): antes la app solo conocía estos 4 tipos y un mantenimiento
  // propuesto por Claude salía como «Borrador» genérico y «Editar» llevaba a /home (reporte de Raykler).
  proponer_mantenimiento: 'Borrador de mantenimiento de vehículo',
  proponer_bitacora: 'Borrador de bitácora de obra',
  proponer_equipo_tecnologico: 'Borrador de equipo tecnológico',
  proponer_cambio_estado_equipo: 'Cambio de situación de equipo',
  proponer_asignacion_equipo: 'Reasignación de equipo',
  proponer_tipo_equipo: 'Nuevo tipo de equipo',
  proponer_equipos_tecnologicos_lote: 'Lote de equipos tecnológicos',
  // EH2 — OC existente: cambio (estado/fecha/notas/total) y «Alinear con Odoo» (Odoo manda; el SGC no escribe en Odoo).
  proponer_actualizacion_oc: 'Cambio en una orden de compra',
  proponer_alinear_oc_con_odoo: 'Alinear una orden de compra con Odoo',
  proponer_orden_de_compra: 'Borrador de orden de compra',
  proponer_cambio_tarea: 'Cambio en una tarea',
  proponer_decision_requisicion: 'Aprobar o rechazar una requisición',
  proponer_correccion_conduce: 'Corrección de un conduce',
  proponer_entrada_inventario: 'Entrada de inventario',
  proponer_solicitud_movimiento: 'Solicitud de movimiento de material',
  proponer_reunion: 'Borrador de reunión',
  proponer_cancelar_reunion: 'Cancelar una reunión',
  proponer_cerrar_acuerdo: 'Cerrar un acuerdo de reunión',
  proponer_decision_legal: 'Decisión de una aprobación legal',
  proponer_actualizacion_expediente: 'Cambio en un expediente legal',
  proponer_mensaje: 'Mensaje directo',
  proponer_cambio_envio_automatico: 'Encender o apagar un envío automático',
  proponer_probar_envio: 'Prueba de un envío automático',
  proponer_nota_de_version: 'Nota de versión',
};
/** EH2 — herramientas que CAMBIAN algo existente (no crean): el texto dice «aplicamos», no «creamos». */
const TOOLS_DE_CAMBIO = new Set([
  'proponer_actualizacion_oc', 'proponer_alinear_oc_con_odoo', 'proponer_cambio_tarea', 'proponer_decision_requisicion',
  'proponer_correccion_conduce', 'proponer_cancelar_reunion', 'proponer_cerrar_acuerdo', 'proponer_decision_legal',
  'proponer_actualizacion_expediente', 'proponer_cambio_estado_equipo', 'proponer_asignacion_equipo',
  'proponer_cambio_envio_automatico',
]);
/** "Editar antes de crear" → el formulario normal de la app para ese tipo. Mismo
 *  honesto sin-pre-llenado que la web (las params del borrador no se traducen a
 *  estado de formulario en ningún lado todavía — follow-up documentado). */
const RUTA_EDITAR_POR_TOOL: Record<string, string> = {
  proponer_tarea: '/tareas',
  proponer_requisicion: '/solicitudes/pedir',
  proponer_conduce: '/transporte/generar-conduce',
  proponer_ruta: '/transporte/rutas/crear',
  proponer_mantenimiento: '/transporte/mantenimientos-general',
  proponer_bitacora: '/bitacora',
  proponer_equipo_tecnologico: '/tecnologia',
  proponer_cambio_estado_equipo: '/tecnologia',
  proponer_asignacion_equipo: '/tecnologia',
  proponer_tipo_equipo: '/tecnologia',
  proponer_equipos_tecnologicos_lote: '/tecnologia',
};

/**
 * CR1 (PROMPT-105 F1) — `/borrador/:id`. Adaptado a una columna de 390 px del mock
 * web `Borrador-claude.dc.html` (OK de Xaviel: mocks van tal cual, columna única
 * para el teléfono). Un solo camino de ejecución (AU1): confirmar llama la MISMA
 * edge `claude-borrador` que usa la web — confirmar dos veces nunca duplica.
 * Online-only: no pasa por el outbox, es una confirmación puntual.
 */
@Component({
  selector: 'app-borrador',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, EmptyState, ...MOTION_DIRECTIVES],
  templateUrl: './borrador.html',
  styleUrl: './borrador.scss',
})
export class BorradorPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private claude = inject(ClaudeConectorService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private location = inject(Location);

  private id = this.route.snapshot.paramMap.get('id') ?? '';

  cargando = signal(true);
  error = signal<string | null>(null);
  borrador = signal<ClaudeBorrador | null>(null);
  detalle = signal<ClaudeBorradorDetalleLinea[]>([]);
  enviando = signal(false);
  resultado = signal<{ ok?: boolean; mensaje?: string; duplicado?: boolean } | null>(null);

  titulo = computed(() => this.i18n.t(TITULO_POR_TOOL[this.borrador()?.tool ?? ''] ?? 'Borrador'));
  fmtRelativa = formatFechaRelativa;
  /** EH2 — cambio sobre algo existente (p. ej. una OC): botones «Confirmar y aplicar» y sin «Editar antes de crear». */
  esCambio = computed(() => TOOLS_DE_CAMBIO.has(this.borrador()?.tool ?? ''));
  /** «Editar antes de crear» solo si hay formulario normal equivalente. */
  puedeEditar = computed(() => !!RUTA_EDITAR_POR_TOOL[this.borrador()?.tool ?? ''] && !this.esCambio());

  constructor() {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      const { borrador, detalle } = await this.claude.obtenerBorrador(this.id);
      this.borrador.set(borrador);
      this.detalle.set(detalle ?? []);
      this.resultado.set(borrador.resultado ?? null);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : this.i18n.t('No se pudo cargar el borrador.'));
    } finally {
      this.cargando.set(false);
    }
  }

  recargar(): void {
    void this.cargar();
  }

  /** Minutos/horas legibles hasta `expira_en` (CR1 §B3: 24 h desde que se creó). */
  tiempoRestante(): string {
    const b = this.borrador();
    if (!b) return '';
    const min = Math.max(0, Math.round((new Date(b.expira_en).getTime() - Date.now()) / 60_000));
    return min >= 60 ? `${Math.round(min / 60)} h` : `${min} min`;
  }

  async confirmar(): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    try {
      const data = await this.claude.confirmar(this.id);
      this.resultado.set(data);
      if (data.ok) {
        await this.cargar();
        this.toast.success(data.duplicado ? this.i18n.t('Ya estaba confirmado.') : this.i18n.t(this.esCambio() ? 'Aplicado correctamente.' : 'Creado correctamente.'));
      } else {
        this.toast.error(data.mensaje || this.i18n.t('No se pudo completar.'));
      }
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo confirmar el borrador.'));
    } finally {
      this.enviando.set(false);
    }
  }

  async descartar(): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    try {
      await this.claude.descartar(this.id);
      await this.cargar();
      this.toast.success(this.i18n.t('Borrador descartado.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo descartar el borrador.'));
    } finally {
      this.enviando.set(false);
    }
  }

  /** Descarta (best-effort) y abre el formulario normal de la app para ese tipo. */
  async editarAntesDeCrear(): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    try {
      await this.claude.descartar(this.id);
    } catch {
      /* best-effort: igual navegamos al formulario normal */
    } finally {
      this.enviando.set(false);
    }
    const ruta = RUTA_EDITAR_POR_TOOL[this.borrador()?.tool ?? ''] ?? '/home';
    void this.router.navigateByUrl(ruta);
  }

  back(): void {
    this.location.back();
  }
}
