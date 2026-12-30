import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Device } from '@capacitor/device';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { CameraService } from '../../../core/services/camera.service';
import { ReunionesService } from '../../../core/services/reuniones.service';
import { GrabacionError, GrabacionReunionService } from '../../../core/services/grabacion-reunion.service';
import { BATERIA_BAJA_PCT, GrabacionLocal, MarcadorTipo } from '../../../core/models/grabacion-reunion.model';
import { accionesDeRecuperacion, estadoLimite, fmtCrono, AccionRecuperar, resumenSubida } from '../../../core/util/grabacion-reunion.util';
import { formatFechaMedia } from '../../../core/util/fecha';

interface Recuperable {
  rec: GrabacionLocal;
  acciones: AccionRecuperar[];
}

/**
 * EJ4 (app) — Grabar una reunión presencial: consentimiento obligatorio → grabar (servicio en primer plano en
 * Android) con cronómetro, onda, marcadores y estado de la subida → terminar y pasar al acta con IA.
 */
@Component({
  selector: 'app-grabar-reunion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './grabar-reunion.html',
  styleUrl: './grabar-reunion.scss',
})
export class GrabarReunionPage implements OnInit, OnDestroy {
  private grab = inject(GrabacionReunionService);
  private reuniones = inject(ReunionesService);
  private camera = inject(CameraService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  network = inject(NetworkService);

  readonly fmt = fmtCrono;
  readonly fmtFecha = formatFechaMedia;
  readonly nativo = this.grab.nativo;
  readonly textoAviso = 'Esta reunión se está grabando para armar el acta. El audio se borra a los 90 días; el acta y la transcripción se quedan. ¿Todos de acuerdo?';

  // Estado del servicio
  activa = this.grab.activa;
  estado = this.grab.estado;
  segundos = this.grab.segundos;
  nivel = this.grab.nivel;
  aviso = this.grab.aviso;

  // Formulario de inicio
  titulo = signal('');
  obraId = signal('');
  obras = signal<{ id: string; nombre: string }[]>([]);
  busqueda = signal('');
  resultados = signal<{ id: string; nombre: string; email: string | null }[]>([]);
  participantes = signal<{ id: string; nombre: string }[]>([]);
  avisoHecho = signal(false);
  iniciando = signal(false);
  terminando = signal(false);
  confirmarTerminar = signal(false);
  reunionIdExistente = signal<string | null>(null);

  recuperables = signal<Recuperable[]>([]);
  avisoBloqueo = signal(false);
  bateria = signal<number | null>(null);

  // Onda de nivel: últimas N muestras.
  historial = signal<number[]>(Array(32).fill(0));
  private ondaTimer: ReturnType<typeof setInterval> | null = null;
  private bateriaTimer: ReturnType<typeof setInterval> | null = null;
  private busq: ReturnType<typeof setTimeout> | null = null;

  grabando = computed(() => this.estado() !== 'idle' && !!this.activa());
  limite = computed(() => estadoLimite(this.segundos()));
  bateriaBaja = computed(() => {
    const b = this.bateria();
    return b != null && b < BATERIA_BAJA_PCT;
  });
  subida = computed(() => resumenSubida(this.activa()?.partes ?? []));
  mb = computed(() => (this.activa() ? this.grab.mbEstimados(this.activa()!) : 0));
  tituloSugerido = computed(() => {
    const obra = this.obras().find((o) => o.id === this.obraId())?.nombre;
    const f = new Date().toLocaleDateString('es-DO', { day: 'numeric', month: 'short' });
    return obra ? `Reunión en ${obra} · ${f}` : `Reunión · ${f}`;
  });

  async ngOnInit(): Promise<void> {
    this.reunionIdExistente.set(this.route.snapshot.queryParamMap.get('reunion'));
    const [obras, rec] = await Promise.all([this.reuniones.obras().catch(() => []), this.grab.recuperables().catch(() => [])]);
    this.obras.set(obras);
    // EO5 — si el servicio nativo sigue grabando, la pantalla se engancha sola (sin tocar «Continuar»).
    let pendientes = rec;
    const vivo = rec.find((x) => x.nativoActivo);
    if (vivo && !this.grab.enCurso()) {
      try {
        await this.grab.continuar(vivo.rec.id);
        pendientes = rec.filter((x) => x !== vivo);
      } catch {
        /* terminó mientras tanto: queda en la lista de recuperables */
      }
    }
    this.recuperables.set(pendientes.map((x) => ({ rec: x.rec, acciones: accionesDeRecuperacion(x.rec, x.nativoActivo) })));
    if (this.grab.enCurso()) {
      this.arrancarVisuales();
      if (this.grab.volvioTrasBloqueo()) this.avisoBloqueo.set(true);
    }
    this.grab.volvioTrasBloqueo.set(false);
    void this.leerBateria();
    this.bateriaTimer = setInterval(() => void this.leerBateria(), 30_000);
  }

  ngOnDestroy(): void {
    if (this.ondaTimer) clearInterval(this.ondaTimer);
    if (this.bateriaTimer) clearInterval(this.bateriaTimer);
    if (this.busq) clearTimeout(this.busq);
  }

  private async leerBateria(): Promise<void> {
    try {
      const b = await Device.getBatteryInfo();
      if (b.batteryLevel != null) this.bateria.set(Math.round(b.batteryLevel * 100));
    } catch {
      /* sin dato de batería */
    }
  }

  private arrancarVisuales(): void {
    if (this.ondaTimer) clearInterval(this.ondaTimer);
    this.ondaTimer = setInterval(() => {
      this.historial.update((h) => [...h.slice(1), this.grab.nivel()]);
    }, 120);
  }

  // ── Participantes (opcional) ────────────────────────────────────────────────────────────────
  onBuscar(v: string): void {
    this.busqueda.set(v);
    if (this.busq) clearTimeout(this.busq);
    this.busq = setTimeout(async () => this.resultados.set(await this.reuniones.buscarUsuarios(v)), 300);
  }
  agregar(u: { id: string; nombre: string }): void {
    if (!this.participantes().some((p) => p.id === u.id)) this.participantes.update((l) => [...l, { id: u.id, nombre: u.nombre }]);
    this.busqueda.set('');
    this.resultados.set([]);
  }
  quitar(id: string): void {
    this.participantes.update((l) => l.filter((p) => p.id !== id));
  }

  // ── Empezar ───────────────────────────────────────────────────────────────────────────────────
  async empezar(): Promise<void> {
    if (!this.avisoHecho() || this.iniciando()) return;
    this.iniciando.set(true);
    try {
      await this.grab.iniciar({
        titulo: this.titulo().trim() || this.tituloSugerido(),
        proyectoId: this.obraId() || null,
        reunionIdExistente: this.reunionIdExistente(),
        participantes: this.participantes().map((p) => p.id),
      });
      this.arrancarVisuales();
      if (!this.network.online()) this.toast.success(this.i18n.t('Sin señal: se graba igual y se sube sola al reconectar.'));
    } catch (e) {
      this.toast.error(e instanceof GrabacionError || e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo empezar a grabar.'));
    } finally {
      this.iniciando.set(false);
    }
  }

  // ── Controles ─────────────────────────────────────────────────────────────────────────────────
  pausaReanuda(): Promise<void> {
    return this.estado() === 'pausada' ? this.grab.reanudar() : this.grab.pausar();
  }

  async marcar(tipo: MarcadorTipo): Promise<void> {
    await this.grab.marcar(tipo);
    const t = { acuerdo: 'Acuerdo', tarea: 'Tarea', pizarra: 'Foto de pizarra' }[tipo];
    this.toast.success(`${this.i18n.t(t)} · ${fmtCrono(this.segundos())}`);
    if (tipo !== 'pizarra') return;
    const a = this.activa();
    if (!a) return;
    const foto = await this.camera.takePhoto().catch(() => null);
    if (!foto) return;
    try {
      await this.reuniones.fotoAgregar({ reunionId: a.reunionIdSrv ?? a.reunionIdExistente, grabacionLocalId: a.id }, foto.blob);
      this.toast.success(this.i18n.t('Foto de pizarra guardada.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo guardar la foto.'));
    }
  }

  pedirTerminar(): void {
    this.confirmarTerminar.set(true);
  }

  async terminar(): Promise<void> {
    if (this.terminando()) return;
    this.confirmarTerminar.set(false);
    this.terminando.set(true);
    try {
      const rec = await this.grab.terminar();
      if (rec) await this.router.navigate(['/reuniones', rec.id, 'acta-ia'], { replaceUrl: true });
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo terminar la grabación.'));
      this.arrancarVisuales();
    } finally {
      this.terminando.set(false);
    }
  }

  // ── Recuperación ────────────────────────────────────────────────────────────────────────────────
  async recuperar(r: Recuperable, accion: AccionRecuperar): Promise<void> {
    try {
      if (accion === 'continuar') {
        await this.grab.continuar(r.rec.id);
        this.arrancarVisuales();
      } else if (accion === 'terminar_y_subir') {
        const rec = await this.grab.terminarYSubir(r.rec.id);
        if (rec) await this.router.navigate(['/reuniones', rec.id, 'acta-ia'], { replaceUrl: true });
      } else if (accion === 'descartar') {
        await this.grab.descartar(r.rec.id);
      }
      this.recuperables.update((l) => l.filter((x) => x.rec.id !== r.rec.id));
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo recuperar la grabación.'));
    }
  }

  back(): void {
    this.location.back();
  }
}
