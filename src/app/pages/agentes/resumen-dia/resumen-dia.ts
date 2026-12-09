import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { EstadoChip } from '../../../shared/ui/estado-chip/estado-chip';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AgentesService } from '../../../core/services/agentes.service';
import { ClaudeConectorService } from '../../../core/services/claude-conector.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { NetworkService } from '../../../core/services/network.service';
import { Agente, AgenteHallazgo } from '../../../core/models/agentes.model';
import { ClaudeBorrador } from '../../../core/models/claude-conector.model';
import { TecTono } from '../../../shared/utils/tec-tono.util';
import { formatFechaRelativa } from '../../../core/util/fecha';
import { agruparResumenDia, GrupoResumen, ItemResumen, rutaApp } from '../../../core/util/resumen-dia.util';
import { abrirUrlExterna } from '../../../core/utils/abrir-url.util';
import { environment } from '../../../../environments/environment';

const AMBITOS_RAYKLER = ['flota', 'inventario'];

/** ED15 — severidad alta/crítica primero. */
export function ordenSeveridad(s: AgenteHallazgo['severidad']): number {
  return { critica: 0, alta: 1, media: 2, baja: 3 }[s] ?? 4;
}

/** ED15 — hallazgos de los agentes de Flota/Inventario, ordenados por severidad y fecha. */
export function hallazgosDeAmbito(hallazgos: AgenteHallazgo[], agentes: Agente[]): AgenteHallazgo[] {
  const ids = new Set(agentes.filter((a) => AMBITOS_RAYKLER.includes(String(a.ambito ?? ''))).map((a) => a.id));
  return hallazgos
    .filter((h) => ids.has(h.agente_id))
    .sort((a, b) => ordenSeveridad(a.severidad) - ordenSeveridad(b.severidad) || b.creado_en.localeCompare(a.creado_en));
}

/**
 * ED15 (PROMPT-163) — "Resumen del día" de los agentes de Flota + Inventario (Raykler).
 * Solo lectura: hallazgos abiertos de su ámbito + borradores de Claude por confirmar.
 * Gate real = RLS (`agente_ambito_visible`); la ruta solo decide a quién se le pinta.
 * EH8/EH15 — SCSS propio (`resumen-dia.scss`, sobre la base de Agentes). La Oficina 3D NO se porta a la app.
 */
@Component({
  selector: 'app-resumen-dia',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton, EmptyState, EstadoChip, TranslatePipe],
  templateUrl: './resumen-dia.html',
  styleUrl: './resumen-dia.scss',
})
export class ResumenDiaPage {
  private service = inject(AgentesService);
  private claude = inject(ClaudeConectorService);
  private ctx = inject(UserContextService);
  private network = inject(NetworkService);
  private router = inject(Router);
  private location = inject(Location);

  loading = signal(true);
  error = signal(false);
  agentes = signal<Agente[]>([]);
  hallazgos = signal<AgenteHallazgo[]>([]);
  borradores = signal<ClaudeBorrador[]>([]);

  delAmbito = computed(() => this.agentes().filter((a) => AMBITOS_RAYKLER.includes(String(a.ambito ?? ''))));
  hallazgosAmbito = computed(() => hallazgosDeAmbito(this.hallazgos(), this.agentes()));
  nombreAgente = (id: string) => this.agentes().find((a) => a.id === id)?.nombre ?? '';

  /** EG9 — el resumen se pinta desde los hallazgos (no desde texto): tarjetas por grupo, repetidos agrupados, días. */
  grupos = computed<GrupoResumen[]>(() =>
    agruparResumenDia(
      this.hallazgosAmbito().map((h) => ({
        id: h.id, severidad: h.severidad, titulo: h.titulo, detalle: h.detalle, ruta: h.ruta ?? null, origen: h.origen,
      })),
    ),
  );
  urgentesTotal = computed(() => this.grupos().reduce((n, g) => n + g.urgentes, 0));
  /** EH8 — contadores de arriba: urgentes / para revisar (el resto) / nuevos hoy / borradores. */
  paraRevisar = computed(() => Math.max(0, this.hallazgosAmbito().length - this.urgentesTotal()));
  nuevosHoy = computed(() => {
    const hoy = new Date().toDateString();
    return this.hallazgosAmbito().filter((h) => new Date(h.creado_en).toDateString() === hoy).length;
  });
  /** EH5 — «última revisión hace X min» (solo si el servidor deja leerla; si no, no se muestra nada). */
  ultimaRevision = signal<string | null>(null);

  /** EG9 — «Ocultar resumen / Mostrar resumen», recordado por persona. */
  oculto = signal(false);
  /** Items repetidos con la lista completa desplegada («Ver los 21»). */
  private expandidos = signal<Set<string>>(new Set());

  private get ambitosPref(): string[] {
    const a = [...new Set(this.delAmbito().map((x) => String(x.ambito)))];
    return a.length ? a : ['flota', 'inventario'];
  }

  get online(): boolean {
    return this.network.online();
  }

  constructor() {
    if (!this.ctx.verResumenAgentes()) {
      void this.router.navigate(['/home'], { replaceUrl: true });
      return;
    }
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    // Tope 12 s (mismo criterio ED7): nunca un esqueleto eterno.
    const tope = setTimeout(() => {
      if (this.loading()) {
        this.loading.set(false);
        this.error.set(true);
      }
    }, 12000);
    try {
      const [agentes, hallazgos, borradores] = await Promise.all([
        this.service.listarAgentes(),
        this.service.hallazgosAbiertos(),
        this.claude.borradoresPendientes().catch(() => [] as ClaudeBorrador[]),
      ]);
      this.agentes.set(agentes);
      this.hallazgos.set(hallazgos);
      this.borradores.set(borradores);
      this.oculto.set(await this.service.resumenOculto(this.ambitosPref));
      void this.service.ultimaCorridaServidor().then((v) => this.ultimaRevision.set(v));
    } catch {
      this.error.set(true);
    } finally {
      clearTimeout(tope);
      this.loading.set(false);
    }
  }

  tono(sev: AgenteHallazgo['severidad']): TecTono {
    return sev === 'critica' ? 'danger' : sev === 'alta' ? 'warning' : sev === 'media' ? 'info' : 'neutral';
  }

  relativo(iso: string | null): string {
    return formatFechaRelativa(iso);
  }

  alternarOculto(): void {
    const nuevo = !this.oculto();
    this.oculto.set(nuevo);
    void this.service.setResumenOculto(nuevo, this.ambitosPref);
  }

  claveItem(g: GrupoResumen, it: ItemResumen): string {
    return `${g.clave}|${it.titulo}`;
  }
  expandido(g: GrupoResumen, it: ItemResumen): boolean {
    return this.expandidos().has(this.claveItem(g, it));
  }
  alternarExpandido(g: GrupoResumen, it: ItemResumen): void {
    const k = this.claveItem(g, it);
    this.expandidos.update((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  }

  /** EG9 — «Ir»: la pantalla equivalente de la app o, si no la hay, la web. */
  tieneIr(ruta: string | null): boolean {
    return !!ruta;
  }
  ir(ruta: string | null): void {
    if (!ruta) return;
    const interna = rutaApp(ruta);
    if (interna) void this.router.navigateByUrl(interna);
    else void abrirUrlExterna(`${environment.webUrl}${ruta.startsWith('/') ? ruta : '/' + ruta}`);
  }

  /** EG11 — «Preguntar a mis agentes»: abre Compa sabiendo desde qué pantalla y de qué ámbito pregunta. */
  preguntarAgentes(): void {
    const primero = this.hallazgosAmbito()[0];
    const ag = primero ? this.agentes().find((a) => a.id === primero.agente_id) : this.delAmbito()[0];
    const ambito = String(ag?.ambito ?? this.ambitosPref[0]);
    void this.router.navigate(['/compa'], { queryParams: { ctx: 'resumen-dia', ambito } });
  }

  abrirBorrador(id: string): void {
    void this.router.navigate(['/borrador', id]);
  }

  back(): void {
    this.location.back();
  }
}
