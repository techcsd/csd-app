import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { ActaIaService, GrabacionAudio } from '../../../core/services/acta-ia.service';
import { Conversacion, MAX_ADJUNTO_BYTES, MensajesService } from '../../../core/services/mensajes.service';
import { ToastService } from '../../../core/services/toast.service';
import { NetworkService } from '../../../core/services/network.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { fmtCrono } from '../../../core/util/grabacion-reunion.util';
import { ubicar, unirAudio } from '../../../core/util/unir-audio.util';
import { formatFechaHumana } from '../../../core/util/fecha';

interface Archivo {
  blob: Blob;
  nombre: string;
  mime: string;
}

/**
 * Audio de una reunión grabada: escucharla seguida (los trozos de 5 min se encadenan), saltar, cambiar la
 * velocidad, compartirla por otra app, guardarla en el teléfono o mandarla a un chat del SGC.
 * No se pinta nada si la reunión no tiene grabación.
 */
@Component({
  selector: 'app-audio-reunion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './audio-reunion.html',
  styleUrl: './audio-reunion.scss',
})
export class AudioReunion implements OnDestroy {
  reunionId = input.required<string>();
  titulo = input('');

  private svc = inject(ActaIaService);
  private mensajes = inject(MensajesService);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private net = inject(NetworkService);

  readonly fmt = fmtCrono;
  readonly fmtFecha = formatFechaHumana;

  grabaciones = signal<GrabacionAudio[]>([]);
  elegida = signal(0);
  borrado = signal(false);
  sinCargar = signal(false);
  sonando = signal(false);
  posicion = signal(0);
  velocidad = signal(1);
  private duraciones = signal<number[]>([]);
  total = computed(() => this.duraciones().reduce((a, b) => a + b, 0));

  preparando = signal('');
  archivos = signal<Archivo[]>([]);
  chats = signal<Conversacion[] | null>(null);
  filtro = signal('');
  chatsFiltrados = computed(() => {
    const q = this.filtro().trim().toLowerCase();
    return (this.chats() ?? []).filter((c) => !q || (c.nombre ?? '').toLowerCase().includes(q)).slice(0, 8);
  });
  enviando = signal(false);
  /** El chat no acepta más de 25 MB por archivo. */
  cabeEnChat = computed(() => this.archivos().every((a) => a.blob.size <= MAX_ADJUNTO_BYTES));

  private audio = new Audio();
  private urls: string[] = [];
  private indice = 0;
  private pendiente: number | null = null; // segundo pedido antes de tener las URLs

  constructor() {
    this.audio.addEventListener('timeupdate', () => this.posicion.set(this.antes(this.indice) + this.audio.currentTime));
    this.audio.addEventListener('play', () => this.sonando.set(true));
    this.audio.addEventListener('pause', () => this.sonando.set(false));
    this.audio.addEventListener('ended', () => {
      if (this.indice + 1 < this.urls.length) this.abrir(this.indice + 1, 0, true);
    });
    // Grabaciones viejas sin duración registrada: la da el propio audio al cargar.
    this.audio.addEventListener('loadedmetadata', () => {
      const d = this.audio.duration;
      if (!this.duraciones()[this.indice] && Number.isFinite(d)) this.duraciones.update((l) => l.map((x, i) => (i === this.indice ? d : x)));
    });
    effect(() => {
      const id = this.reunionId();
      this.net.online();
      untracked(() => {
        if (!this.grabaciones().length) void this.cargar(id);
      });
    });
  }

  ngOnDestroy(): void {
    this.audio.pause();
    this.audio.removeAttribute('src');
  }

  private async cargar(id: string): Promise<void> {
    if (!this.net.online()) {
      this.sinCargar.set(true);
      return;
    }
    try {
      const r = await this.svc.grabaciones(id);
      this.sinCargar.set(false);
      this.borrado.set(r.borradas);
      this.grabaciones.set(r.grabaciones);
      if (r.grabaciones.length) await this.elegir(0);
    } catch {
      this.sinCargar.set(true);
    }
  }

  async elegir(i: number): Promise<void> {
    this.audio.pause();
    this.elegida.set(i);
    this.archivos.set([]);
    this.chats.set(null);
    this.posicion.set(0);
    const g = this.grabaciones()[i];
    this.duraciones.set(g.partes.map((p) => p.segundos || 0));
    this.urls = [];
    try {
      this.urls = await this.svc.audioUrls(g.partes.map((p) => p.path));
      if (this.pendiente !== null) this.irA(this.pendiente);
      else this.abrir(0, 0, false);
    } catch {
      this.toast.error(this.i18n.t('No se pudo reproducir el audio.'));
    }
  }

  private antes(indice: number): number {
    return this.duraciones()
      .slice(0, indice)
      .reduce((a, b) => a + b, 0);
  }

  private abrir(indice: number, offset: number, sonar: boolean): void {
    if (!this.urls[indice]) return;
    if (indice !== this.indice || this.audio.src !== this.urls[indice]) {
      this.indice = indice;
      this.audio.src = this.urls[indice];
    }
    this.audio.currentTime = offset;
    this.audio.playbackRate = this.audio.defaultPlaybackRate = this.velocidad();
    this.posicion.set(this.antes(indice) + offset);
    if (sonar) void this.audio.play().catch(() => this.toast.error(this.i18n.t('No se pudo reproducir el audio.')));
  }

  alternar(): void {
    if (!this.audio.paused) this.audio.pause();
    else if (this.audio.error) void this.elegir(this.elegida()); // URL vencida o sin señal: se vuelven a firmar
    else void this.audio.play().catch(() => this.toast.error(this.i18n.t('No se pudo reproducir el audio.')));
  }

  /** Salta a un segundo de la reunión y suena (también lo usa la transcripción). */
  irA(segundo: number): void {
    if (this.borrado()) {
      this.toast.error(this.i18n.t('El audio ya no está disponible (se borra a los 90 días).'));
      return;
    }
    if (!this.urls.length || this.elegida() !== 0) {
      // La transcripción es de la grabación más reciente: si hay otra puesta, se cambia.
      this.pendiente = segundo;
      if (this.grabaciones().length && this.elegida() !== 0) void this.elegir(0);
      return;
    }
    this.pendiente = null;
    const { indice, offset } = ubicar(this.duraciones(), segundo);
    this.abrir(indice, offset, true);
  }

  saltar(delta: number): void {
    const destino = Math.max(0, this.posicion() + delta);
    const { indice, offset } = ubicar(this.duraciones(), destino);
    this.abrir(indice, offset, !this.audio.paused);
  }

  mover(valor: string): void {
    const { indice, offset } = ubicar(this.duraciones(), Number(valor));
    this.abrir(indice, offset, !this.audio.paused);
  }

  cambiarVelocidad(): void {
    const v = this.velocidad() === 1 ? 1.5 : this.velocidad() === 1.5 ? 2 : 1;
    this.velocidad.set(v);
    this.audio.playbackRate = this.audio.defaultPlaybackRate = v;
  }

  // ── Compartir / guardar / mandar al chat ─────────────────────────────────────────────────────
  /** Baja el audio y lo une en un archivo. Va aparte del botón de compartir: el navegador exige un toque reciente. */
  async preparar(): Promise<void> {
    const g = this.grabaciones()[this.elegida()];
    if (!g || this.preparando()) return;
    try {
      const blobs: Blob[] = [];
      for (const [i, p] of g.partes.entries()) {
        this.preparando.set(`${i + 1} / ${g.partes.length}`);
        blobs.push(await this.svc.descargarAudio(p.path));
      }
      const ext = (g.partes[0].path.split('.').pop() ?? 'm4a').toLowerCase();
      const base = this.nombreBase(g);
      const uno =
        blobs.length === 1
          ? { blob: blobs[0], ext, mime: blobs[0].type || (ext === 'webm' ? 'audio/webm' : ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4') }
          : unirAudio(await Promise.all(blobs.map((b) => b.arrayBuffer())), ext);
      this.archivos.set(
        uno
          ? [{ blob: uno.blob, nombre: `${base}.${uno.ext}`, mime: uno.mime }]
          : blobs.map((b, i) => ({ blob: b, nombre: `${base}-parte${i + 1}.${ext}`, mime: b.type || 'audio/mp4' })),
      );
    } catch {
      this.toast.error(this.i18n.t('No se pudo descargar el audio.'));
    } finally {
      this.preparando.set('');
    }
  }

  private nombreBase(g: GrabacionAudio): string {
    const limpio = this.titulo()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    return `${limpio || 'reunion'}-${g.fecha.slice(0, 10)}`;
  }

  async compartir(): Promise<void> {
    const files = this.archivos().map((a) => new File([a.blob], a.nombre, { type: a.mime }));
    if (Capacitor.isNativePlatform()) {
      try {
        const uris: string[] = [];
        for (const a of this.archivos()) uris.push(await this.escribir(a, Directory.Cache));
        await Share.share({ title: this.titulo(), files: uris });
      } catch {
        /* cerrar la hoja de compartir rechaza la promesa */
      }
      return;
    }
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files, title: this.titulo() });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    await this.guardar();
  }

  async guardar(): Promise<void> {
    try {
      if (Capacitor.isNativePlatform()) {
        for (const a of this.archivos()) await this.escribir(a, Directory.Documents);
        this.toast.success(this.i18n.t('Audio guardado en Documentos.'));
        return;
      }
      for (const a of this.archivos()) {
        const url = URL.createObjectURL(a.blob);
        const el = document.createElement('a');
        el.href = url;
        el.download = a.nombre;
        el.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } catch {
      this.toast.error(this.i18n.t('No se pudo guardar el audio. Usa «Compartir».'));
    }
  }

  private async escribir(a: Archivo, directory: Directory): Promise<string> {
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(r.error);
      r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
      r.readAsDataURL(a.blob);
    });
    return (await Filesystem.writeFile({ path: a.nombre, data, directory })).uri;
  }

  async abrirChats(): Promise<void> {
    try {
      this.chats.set(await this.mensajes.listarConversaciones());
    } catch {
      this.toast.error(this.i18n.t('Necesitas conexión para ver tus chats.'));
    }
  }

  async enviarA(c: Conversacion): Promise<void> {
    if (this.enviando()) return;
    this.enviando.set(true);
    try {
      for (const a of this.archivos()) await this.mensajes.enviarAdjunto(c.id, a, this.titulo() || null);
      this.chats.set(null);
      this.toast.success(this.net.online() ? this.i18n.t('Audio enviado al chat.') : this.i18n.t('Se enviará al recuperar señal.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo enviar.'));
    } finally {
      this.enviando.set(false);
    }
  }
}
