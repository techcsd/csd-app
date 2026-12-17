import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { NavGuardService } from '../../core/services/nav-guard.service';
import { ToastService } from '../../core/services/toast.service';
import { NetworkService } from '../../core/services/network.service';
import { UserContextService } from '../../core/services/user-context.service';
import { ClaudeModuloService, ClaudeDescargaError } from '../../core/services/claude-modulo.service';
import { ClaudeConectorService } from '../../core/services/claude-conector.service';
import { ErrorReportService } from '../../core/services/error-report.service';
import { ClaudeMiConexion } from '../../core/models/claude-conector.model';
import { ClaudeEncuestaRespuesta, ClaudePack, ClaudeProgreso, ClaudeSkill, ClaudeSkillBorrador } from '../../core/models/claude-modulo.model';
import { generarSkillMd, generarSlug } from '../../core/util/claude-skill-md';

type Tab = 'inicio' | 'skills' | 'crear' | 'encuesta';

/**
 * DM1-DM4/DM-08/DM-09/DM-11/DM-13/DM-17 (ronda DM, PROMPT 141 F1/F2) — Módulo
 * Claude en la app: Setup (checklist), biblioteca de skills por rol (ver/
 * descargar/compartir), crear skill sencilla y la encuesta corta de auditoría.
 * Administrar/aprobar/auditoría son web-only (DM-00). Sin gate de módulo (como
 * Notas/Configuración): todo usuario autenticado.
 */
@Component({
  selector: 'app-claude-modulo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, EmptyState, TranslatePipe],
  templateUrl: './claude-modulo.html',
  styleUrl: './claude-modulo.scss',
})
export class ClaudeModuloPage {
  private claude = inject(ClaudeModuloService);
  private conector = inject(ClaudeConectorService);
  private errores = inject(ErrorReportService);
  private navGuard = inject(NavGuardService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private ctx = inject(UserContextService);
  private router = inject(Router);
  network = inject(NetworkService);

  tab = signal<Tab>('inicio');
  loading = signal(true);

  progreso = signal<ClaudeProgreso | null>(null);
  conexion = signal<ClaudeMiConexion | null>(null);
  skills = signal<ClaudeSkill[]>([]);
  packs = signal<ClaudePack[]>([]);
  encuesta = signal<ClaudeEncuestaRespuesta | null>(null);

  private misRoles = this.ctx.roles;

  /** DM-11 — "Recomendadas para tu rol" arriba, el resto debajo; la unión de roles
   *  si la persona tiene varios (sin curar nada persona por persona). */
  skillsRecomendadas = computed(() => {
    const roles = new Set(this.misRoles());
    return this.skills().filter((s) => s.estado === 'publicada' && s.ambito === 'rol' && s.roles.some((r) => roles.has(r)));
  });
  skillsEmpresa = computed(() => this.skills().filter((s) => s.estado === 'publicada' && s.ambito === 'empresa'));
  misSkills = computed(() => this.skills().filter((s) => s.estado !== 'publicada'));

  /** EJ2d — «Empieza aquí»: cada paso se comprueba solo con lo que el servidor ya vio. */
  pasos = computed(() => {
    const p = this.progreso();
    const c = this.conexion();
    return {
      conectar: !!(p?.conecto_sgc || c?.conectado),
      pregunta: !!((c?.preguntas_reales ?? 0) > 0 || p?.probo_pregunta),
      paquete: !!p?.descargo_setup,
      subir: !!(p?.subio_primera_skill || c?.uso_skill),
    };
  });
  pasosCompletos = computed(() => Object.values(this.pasos()).filter(Boolean).length);
  progresoPct = computed(() => Math.round((this.pasosCompletos() / 4) * 100));

  /** EJ2d — el paquete de TU puesto (rol); si no hay, el de arranque general. */
  packDeMiPuesto = computed(() => {
    const roles = new Set(this.misRoles());
    const ps = this.packs();
    return ps.find((p) => p.tipo === 'rol' && p.rol && roles.has(p.rol)) ?? ps.find((p) => p.tipo === 'setup') ?? ps[0] ?? null;
  });
  copiado = signal<string | null>(null);
  readonly preguntasEjemplo = [
    '¿Qué requisiciones tengo pendientes esta semana?',
    '¿Cuánto stock hay de cemento en cada almacén?',
    'Resúmeme lo que pasó ayer en mis obras.',
  ];

  // ── Crear (DM-09) ─────────────────────────────────────────────────────────
  borrador: ClaudeSkillBorrador = { titulo: '', queHace: '', cuandoUsarla: '', pasos: '', ejemplo: '' };
  guardandoSkill = signal(false);
  vistaPreviaMd = computed(() => (this.borrador.titulo.trim() ? generarSkillMd(generarSlug(this.borrador.titulo), this.borrador) : ''));

  // ── Encuesta (DM-17) ─────────────────────────────────────────────────────
  encuestaForm: ClaudeEncuestaRespuesta = {
    usa_hoy: '',
    tareas: '',
    tarea_repetida: '',
    que_frena: '',
    documento_semanal: '',
    que_deberia_hacer: '',
  };
  guardandoEncuesta = signal(false);

  descargandoId = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  setTab(t: Tab): void {
    this.tab.set(t);
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [progreso, skills, packs, encuesta, conexion] = await Promise.all([
        this.claude.miProgreso(),
        this.claude.listarSkills().catch(() => []),
        this.claude.listarPacks().catch(() => []),
        this.claude.miEncuesta().catch(() => null),
        this.conector.miConexion().catch(() => null),
      ]);
      this.progreso.set(progreso);
      this.conexion.set(conexion);
      this.skills.set(skills);
      this.packs.set(packs);
      this.encuesta.set(encuesta);
      if (encuesta) this.encuestaForm = { ...encuesta };
    } finally {
      this.loading.set(false);
    }
  }

  // ── Setup (DM-13) ─────────────────────────────────────────────────────────
  async marcar(campo: keyof ClaudeProgreso): Promise<void> {
    const anterior = this.progreso();
    this.progreso.update((p) => (p ? { ...p, [campo]: true } : p));
    try {
      await this.claude.marcarProgreso(campo);
    } catch {
      this.progreso.set(anterior); // best-effort: revierte si falló
    }
  }

  irAMiConexion(): void {
    void this.router.navigate(['/perfil/claude']);
  }

  /** EJ2c — texto real en palabras simples; si decimos «avisamos», de verdad se reporta. */
  private errorDescarga(e: unknown, queIntentaba: string): string {
    if (e instanceof ClaudeDescargaError) {
      const aviso = ['sin_archivo', 'archivo_ilegible', 'vacio'].includes(e.codigo ?? '') || (e.status ?? 0) >= 500;
      if (aviso) {
        void this.errores.report('error', `[claude] ${queIntentaba}: ${e.codigo ?? e.status} ${e.message}`, { pantalla: 'claude', codigo: e.codigo });
        return `${this.i18n.t(e.message)} ${this.i18n.t('Ya avisamos a Tecnología.')}`;
      }
      return this.i18n.t(e.message);
    }
    return this.i18n.t('No pudimos descargarlo. Revisa tu conexión e intenta de nuevo.');
  }

  // ── Skills: descargar/compartir (DM-08) ──────────────────────────────────
  async descargar(s: ClaudeSkill): Promise<void> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para descargar.'));
      return;
    }
    this.descargandoId.set(s.id);
    try {
      const blob = await this.claude.descargarSkillZip(s.id);
      const dest = await this.claude.guardarZip(blob, `${s.slug}.zip`);
      this.toast.success(this.i18n.t('Guardado: {dest}', { dest }));
    } catch (e) {
      this.toast.error(this.errorDescarga(e, `skill ${s.slug}`));
    } finally {
      this.descargandoId.set(null);
    }
  }

  async compartir(s: ClaudeSkill): Promise<void> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para compartir.'));
      return;
    }
    this.descargandoId.set(s.id);
    try {
      const blob = await this.claude.descargarSkillZip(s.id);
      await this.claude.compartirZip(blob, `${s.slug}.zip`, s.nombre);
    } catch (e) {
      this.toast.error(this.errorDescarga(e, `compartir skill ${s.slug}`));
    } finally {
      this.descargandoId.set(null);
    }
  }

  /** EJ2b — compartir el paquete (un .zip por skill + LEEME) a la app de Claude o al gestor de archivos. */
  async compartirPack(p: ClaudePack): Promise<void> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para compartir.'));
      return;
    }
    this.descargandoId.set(p.id);
    try {
      const blob = await this.claude.descargarPackZip(p.id);
      await this.claude.compartirZip(blob, `${p.slug}.zip`, p.nombre);
      this.progreso.update((x) => (x ? { ...x, descargo_setup: true } : x));
      void this.claude.marcarProgreso('descargo_setup').catch(() => undefined);
    } catch (e) {
      this.toast.error(this.errorDescarga(e, `compartir pack ${p.slug}`));
    } finally {
      this.descargandoId.set(null);
    }
  }

  /** EJ2d paso 4 — «Ya las subí» (manual; se confirma solo si el conector ve uso de una skill). */
  yaLasSubi(): Promise<void> {
    return this.marcar('subio_primera_skill');
  }

  async copiar(texto: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.i18n.t(texto));
      this.copiado.set(texto);
      setTimeout(() => this.copiado.set(null), 2000);
    } catch {
      this.toast.error(this.i18n.t('No se pudo copiar.'));
    }
  }

  async descargarPack(p: ClaudePack): Promise<void> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para descargar.'));
      return;
    }
    this.descargandoId.set(p.id);
    try {
      const blob = await this.claude.descargarPackZip(p.id);
      const dest = await this.claude.guardarZip(blob, `${p.slug}.zip`);
      this.progreso.update((x) => (x ? { ...x, descargo_setup: true } : x));
      void this.claude.marcarProgreso('descargo_setup').catch(() => undefined);
      this.toast.success(this.i18n.t('Guardado: {dest}', { dest }));
    } catch (e) {
      this.toast.error(this.errorDescarga(e, `pack ${p.slug}`));
    } finally {
      this.descargandoId.set(null);
    }
  }

  // ── Crear (DM-09) ─────────────────────────────────────────────────────────
  crearValido(): boolean {
    return !!(this.borrador.titulo.trim() && this.borrador.queHace.trim() && this.borrador.cuandoUsarla.trim());
  }

  async guardarSkill(): Promise<void> {
    if (!this.crearValido() || this.guardandoSkill()) return;
    this.guardandoSkill.set(true);
    try {
      const slug = generarSlug(this.borrador.titulo);
      const md = generarSkillMd(slug, this.borrador);
      await this.claude.crearSkillTexto(slug, this.borrador.titulo.trim(), this.borrador.queHace.trim(), md);
      this.toast.success(
        this.network.online()
          ? this.i18n.t('Skill creada. Ya puedes descargarla en Skills.')
          : this.i18n.t('Se creará al reconectar. La verás en Skills.'),
      );
      this.borrador = { titulo: '', queHace: '', cuandoUsarla: '', pasos: '', ejemplo: '' };
      this.tab.set('skills');
      void this.load();
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo crear la skill.'));
    } finally {
      this.guardandoSkill.set(false);
    }
  }

  // ── Encuesta (DM-17) ─────────────────────────────────────────────────────
  async guardarEncuesta(): Promise<void> {
    if (this.guardandoEncuesta()) return;
    this.guardandoEncuesta.set(true);
    try {
      await this.claude.guardarEncuesta(this.encuestaForm);
      this.encuesta.set({ ...this.encuestaForm });
      this.toast.success(
        this.network.online()
          ? this.i18n.t('¡Gracias! Tu respuesta quedó guardada.')
          : this.i18n.t('Se guardará al reconectar.'),
      );
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo guardar la encuesta.'));
    } finally {
      this.guardandoEncuesta.set(false);
    }
  }

  back(): void {
    this.navGuard.back('/perfil');
  }
}
