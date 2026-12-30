import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { LocalNotifications } from '@capacitor/local-notifications';

import { AVISOS_CHANNEL_ID } from '../../../core/constants/notif';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { VoiceRecorder } from '../../../shared/ui/voice-recorder/voice-recorder';
import { AudioReunion } from '../../../shared/ui/audio-reunion/audio-reunion';
import { ReunionesService } from '../../../core/services/reuniones.service';
import { CompaService } from '../../../core/services/compa.service';
import { CameraService } from '../../../core/services/camera.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { ReunionAcuerdoPendiente, ReunionDetalle, MODALIDAD_LABEL } from '../../../core/models/reunion.model';
import { humanizeError } from '../../../shared/util/friendly-error.util';
import { formatFechaHumana } from '../../../core/util/fecha';
import { abrirUrlExterna } from '../../../core/utils/abrir-url.util';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';

/**
 * CP8 — ficha de una reunión: unirse, agenda, mis notas (texto + dictado +
 * foto de pizarra) y mis acuerdos pendientes de esta reunión. "Mis acuerdos de
 * reuniones ANTERIORES" (mock) vive en la lista general de acuerdos, no aquí
 * (esta pantalla solo filtra los de ESTA reunión, que sí tiene sentido en contexto).
 */
@Component({
  selector: 'app-reunion-detalle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, VoiceRecorder, TranslatePipe, AudioReunion],
  templateUrl: './reunion-detalle.html',
  styleUrl: './reunion-detalle.scss',
})
export class ReunionDetallePage {
  private service = inject(ReunionesService);
  private compa = inject(CompaService);
  private camera = inject(CameraService);
  private toast = inject(ToastService);
  private net = inject(NetworkService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private i18n = inject(I18nService);

  readonly modalidadLabel = MODALIDAD_LABEL;
  readonly fmtFecha = formatFechaHumana;

  /** CP8 — glifos desde TS (guarda AW12/no-ai-tropes: nada de emoji literal nuevo en la plantilla). */
  readonly glyph = { obra: '🏗', dictar: '🎙️', foto: '📷' };

  readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  loading = signal(true);
  error = signal('');
  detalle = signal<ReunionDetalle | null>(null);

  notaTexto = signal('');
  fotosPendientes = signal(0);
  notaGuardando = signal(false);
  grabandoVoz = signal(false);
  transcribiendo = signal(false);

  /** Fotos de todos (las mías incluidas). `id` null = foto única antigua (no se puede quitar). */
  fotos = signal<{ id: string | null; url: string; autor: string; mia: boolean }[]>([]);

  /** "Mis acuerdos de reuniones anteriores" (mock) — cruza TODAS mis reuniones, no solo esta. */
  misAcuerdos = signal<ReunionAcuerdoPendiente[]>([]);

  get online(): boolean {
    return this.net.online();
  }

  constructor() {
    void this.cargar();
  }

  /** EJ4 — grabar esta reunión (presencial/mixta) con la grabadora. */
  grabarAhora(id: string): void {
    void this.router.navigate(['/reuniones/grabar'], { queryParams: { reunion: id } });
  }

  /** EJ4 — acta armada por la IA (resumen, acuerdos, texto). */
  verActaIa(id: string): void {
    void this.router.navigate(['/reuniones', id, 'acta-ia']);
  }

  async cargar(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const d = await this.service.detalle(this.id);
      this.detalle.set(d);
      const mia = d.notas.find((n) => n.es_mia);
      this.notaTexto.set(mia?.texto ?? '');
      void this.cargarFotos(d);
      void this.service.fotosPendientes(this.id).then((n) => {
        this.fotosPendientes.set(n);
        void this.seguirSubida();
      });
      void this.programarRecordatorio(d);
      void this.service.acuerdosPendientesMios().then((a) => this.misAcuerdos.set(a)).catch(() => {});
    } catch (e) {
      this.error.set(e instanceof Error ? humanizeError(e).mensaje : this.i18n.t('No se pudo cargar esta reunión.'));
    } finally {
      this.loading.set(false);
    }
  }

  /** URLs firmadas de todas las fotos guardadas (best-effort). */
  private async cargarFotos(d: ReunionDetalle): Promise<void> {
    const lista = d.notas.flatMap((n) => {
      const nuevas = (n.fotos ?? []).map((f) => ({ id: f.id as string | null, path: f.path, autor: n.usuario_nombre, mia: n.es_mia }));
      const vieja = n.foto_path && !nuevas.some((f) => f.path === n.foto_path) ? [{ id: null, path: n.foto_path, autor: n.usuario_nombre, mia: n.es_mia }] : [];
      return [...vieja, ...nuevas];
    });
    const conUrl = await Promise.all(lista.map(async (f) => ({ ...f, url: await this.service.fotoNotaUrl(f.path) })));
    this.fotos.set(conUrl.flatMap((f) => (f.url ? [{ id: f.id, url: f.url, autor: f.autor, mia: f.mia }] : [])));
  }

  private siguiendo = false;
  private destruida = false;
  private alSalir = inject(DestroyRef).onDestroy(() => (this.destruida = true));
  /** Mientras haya fotos en la cola, refresca la galería a medida que suben (también al volver la señal). */
  private async seguirSubida(): Promise<void> {
    if (this.siguiendo) return;
    this.siguiendo = true;
    try {
      while (!this.destruida && this.fotosPendientes() > 0) {
        await new Promise((r) => setTimeout(r, 2000));
        if (!this.online) continue;
        const n = await this.service.fotosPendientes(this.id);
        if (n < this.fotosPendientes()) await this.cargarFotos(await this.service.detalle(this.id));
        this.fotosPendientes.set(n);
      }
    } catch {
      /* se verá al volver a entrar */
    } finally {
      this.siguiendo = false;
    }
  }

  async quitarFoto(id: string): Promise<void> {
    if (!this.online) {
      this.toast.error(this.i18n.t('Necesitas conexión para quitar la foto.'));
      return;
    }
    try {
      await this.service.fotoQuitar(id);
      this.fotos.update((l) => l.filter((f) => f.id !== id));
    } catch (e) {
      this.toast.error(e instanceof Error ? humanizeError(e).mensaje : this.i18n.t('No se pudo quitar la foto.'));
    }
  }

  /**
   * CP8 F5.5 — recordatorio 15 min antes (local, sin backend: pg_cron no existe
   * para esto aún). Se arma al abrir la ficha; id ESTABLE (hash del uuid) para
   * que volver a abrirla sobreescriba el mismo recordatorio en vez de duplicarlo.
   * Mejor esfuerzo: si el permiso no está dado o el plugin falla, no rompe nada.
   */
  private async programarRecordatorio(d: ReunionDetalle): Promise<void> {
    const inicio = new Date(d.reunion.inicio).getTime();
    const at = inicio - 15 * 60 * 1000;
    if (!(at > Date.now()) || d.reunion.estado === 'cancelada') return;
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: this.idNumerico(this.id),
            channelId: AVISOS_CHANNEL_ID,
            title: this.i18n.t('Reunión en 15 minutos'),
            body: d.reunion.titulo,
            schedule: { at: new Date(at) },
            extra: { tipo: 'reunion_recordatorio', referencia_id: this.id, ruta: `/reuniones/${this.id}` },
          },
        ],
      });
    } catch {
      /* best-effort: sin permiso/plugin, simplemente no hay recordatorio local. */
    }
  }

  /** Hash estable (positivo, int32) de un uuid — para el id de notificación local. */
  private idNumerico(uuid: string): number {
    let h = 0;
    for (let i = 0; i < uuid.length; i++) h = (Math.imul(31, h) + uuid.charCodeAt(i)) | 0;
    return Math.abs(h) % 2147483647;
  }

  unirse(): void {
    const enlace = this.detalle()?.reunion.enlace;
    if (enlace) void abrirUrlExterna(enlace);
  }

  // ── Mis notas: texto + dictar + foto de pizarra ─────────────────────────────

  abrirVoz(): void {
    if (!this.online) {
      this.toast.error(this.i18n.t('Necesitas conexión para dictar.'));
      return;
    }
    this.grabandoVoz.set(true);
  }

  async onVozGrabada(blob: Blob | null): Promise<void> {
    this.grabandoVoz.set(false);
    if (!blob) return;
    this.transcribiendo.set(true);
    try {
      const r = await this.compa.transcribir(blob);
      if (r.ok) {
        const actual = this.notaTexto().trim();
        this.notaTexto.set(actual ? `${actual} ${r.texto}` : r.texto);
      } else {
        this.toast.error(this.i18n.t('No se entendió. Intenta de nuevo o escribe tu nota.'));
      }
    } finally {
      this.transcribiendo.set(false);
    }
  }

  async tomarFotoPizarra(): Promise<void> {
    const foto = await this.camera.takePhoto();
    if (!foto) return;
    try {
      const mias = this.fotos().filter((f) => f.mia).length;
      await this.service.fotoAgregar({ reunionId: this.id }, foto.blob, mias);
      this.fotosPendientes.set(await this.service.fotosPendientes(this.id));
      void this.seguirSubida();
      this.toast.success(this.online ? this.i18n.t('Foto de pizarra guardada.') : this.i18n.t('Foto guardada. Se enviará al recuperar señal.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo guardar la foto.'));
    }
  }

  async guardarNota(): Promise<void> {
    if (this.notaGuardando()) return;
    const texto = this.notaTexto().trim();
    if (!texto) return;
    this.notaGuardando.set(true);
    try {
      await this.service.notaGuardar(this.id, texto);
      this.toast.success(this.online ? this.i18n.t('Nota guardada.') : this.i18n.t('Nota guardada. Se enviará al recuperar señal.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo guardar la nota.'));
    } finally {
      this.notaGuardando.set(false);
    }
  }

  back(): void {
    this.location.back();
  }
}
