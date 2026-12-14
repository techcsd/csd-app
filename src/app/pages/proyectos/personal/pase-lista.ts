import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';

import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CollapsibleSelect } from '../../../shared/ui/collapsible-select/collapsible-select';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { NetworkService } from '../../../core/services/network.service';
import { ToastService } from '../../../core/services/toast.service';
import { EscanerService } from '../../../core/services/escaner.service';
import { PersonalObraService } from '../../../core/services/personal-obra.service';
import { PaseListaService, PaseVerificacion, ResultadoPase } from '../../../core/services/pase-lista.service';
import { extraerCarnet } from '../../../core/util/carnet-qr';
import { MOTION_DIRECTIVES } from '../../../shared/motion';

const FRASE: Record<ResultadoPase, string> = {
  de_esta_obra: 'Es de esta obra',
  otra_obra: 'Registrado en otra obra',
  vetado: 'Persona vetada',
  inactivo: 'Inactivo o carnet reemitido',
  no_existe: 'No existe',
};

/**
 * EI3 — Pase de lista con carnet: el ingeniero escanea el QR del carnet, ve la foto del
 * registro y confirma que la persona es de esta obra y que coincide. Marca presente hoy
 * (outbox, funciona sin señal con la lista descargada).
 */
@Component({
  selector: 'app-pase-lista',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Skeleton, CollapsibleSelect, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './pase-lista.html',
  styleUrl: './pase-lista.scss',
})
export class PaseListaPage implements OnInit {
  private service = inject(PersonalObraService);
  private pase = inject(PaseListaService);
  private escaner = inject(EscanerService);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  private toast = inject(ToastService);
  private i18n = inject(I18nService);
  private network = inject(NetworkService);

  readonly online = this.network.online;
  readonly glyphEscaner = '📷';
  readonly glyphSonido = '🔊';
  readonly glyphMudo = '🔇';
  readonly glyphObra = '🏗';

  loading = signal(true);
  obras = signal<{ id: string; nombre: string }[]>([]);
  obraId = signal('');
  resultado = signal<PaseVerificacion | null>(null);
  escribiendo = signal(false);
  numero = signal('');
  trabajando = signal(false);
  docAmpliado = signal(false);
  sonido = signal(this.leerSonido());

  obraOptions = computed(() => this.obras().map((o) => ({ id: o.id, label: o.nombre })));
  obraNombre = computed(() => this.obras().find((o) => o.id === this.obraId())?.nombre ?? '');
  conteo = computed(() => {
    this.pase.marcas();
    this.pase.lista();
    return this.pase.conteo(this.obraId());
  });
  vieja = computed(() => {
    const at = this.pase.descargadoAt();
    return at !== null && Date.now() - at > 24 * 3600_000;
  });

  frase = (r: ResultadoPase): string => this.i18n.t(FRASE[r]);
  tono = (r: ResultadoPase): 'ok' | 'aviso' | 'malo' => (r === 'de_esta_obra' ? 'ok' : r === 'otra_obra' || r === 'inactivo' ? 'aviso' : 'malo');

  async ngOnInit(): Promise<void> {
    try {
      const obras = await this.service.getObras();
      this.obras.set(obras);
      const q = this.route.snapshot.queryParamMap.get('obra');
      // Sin obra indicada: la primera que tenga personal con carnet (si no, la primera).
      const conCarnet = new Set((await this.service.listar().catch(() => [])).filter((p) => !!p.carnet_numero).map((p) => p.proyecto_id));
      this.obraId.set(q && obras.some((o) => o.id === q) ? q : (obras.find((o) => conCarnet.has(o.id))?.id ?? obras[0]?.id ?? ''));
      if (this.obraId()) await this.pase.abrir(this.obraId());
    } finally {
      this.loading.set(false);
    }
  }

  async cambiarObra(id: string): Promise<void> {
    this.obraId.set(id);
    this.resultado.set(null);
    this.loading.set(true);
    try {
      await this.pase.abrir(id);
    } finally {
      this.loading.set(false);
    }
  }

  back(): void {
    this.location.back();
  }

  async escanear(): Promise<void> {
    if (this.trabajando() || !this.obraId()) return;
    this.resultado.set(null);
    const texto = await this.escaner.leer();
    if (texto == null) return;
    await this.resolver(texto);
  }

  async resolverEscrito(): Promise<void> {
    const t = this.numero();
    this.escribiendo.set(false);
    this.numero.set('');
    await this.resolver(t);
  }

  private async resolver(texto: string): Promise<void> {
    const carnet = extraerCarnet(texto);
    if (!carnet) {
      this.feedback('malo');
      this.toast.error(this.i18n.t('Este QR no es de un carnet de CSD.'));
      return;
    }
    this.trabajando.set(true);
    try {
      const r = await this.pase.verificar(carnet, this.obraId());
      this.docAmpliado.set(false);
      this.resultado.set(r);
      setTimeout(() => document.querySelector('.pl-hoja')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
      this.feedback(this.tono(r.resultado));
    } finally {
      this.trabajando.set(false);
    }
  }

  async marcar(): Promise<void> {
    const r = this.resultado();
    if (!r?.persona || this.trabajando()) return;
    this.trabajando.set(true);
    try {
      await this.pase.marcar(r.persona.id, this.obraId());
      this.toast.success(this.online() ? this.i18n.t('Marcado presente.') : this.i18n.t('Marcado — se enviará al volver la señal.'));
      this.resultado.set({ ...r, yaMarcadoAt: new Date().toISOString() });
    } catch {
      this.toast.error(this.i18n.t('No se pudo marcar. Intenta de nuevo.'));
    } finally {
      this.trabajando.set(false);
    }
  }

  async noCoincide(): Promise<void> {
    const r = this.resultado();
    if (!r?.persona || this.trabajando()) return;
    this.trabajando.set(true);
    try {
      await this.pase.noCoincide(r.persona.id, this.obraId());
      this.toast.success(this.i18n.t('Reportado: no es la persona de la foto.'));
      this.resultado.set(null);
    } catch {
      this.toast.error(this.i18n.t('No se pudo reportar. Intenta de nuevo.'));
    } finally {
      this.trabajando.set(false);
    }
  }

  siguiente(): void {
    this.resultado.set(null);
    void this.escanear();
  }

  hora(iso: string | null): string {
    return iso ? new Date(iso).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }) : '';
  }

  alternarSonido(): void {
    this.sonido.update((s) => !s);
    try {
      localStorage.setItem('pase_sonido', this.sonido() ? '1' : '0');
    } catch {
      /* sin almacenamiento */
    }
  }

  private leerSonido(): boolean {
    try {
      return localStorage.getItem('pase_sonido') !== '0';
    } catch {
      return true;
    }
  }

  /** Vibración corta + tono por resultado (el tono usa WebAudio: respeta el interruptor de silencio). */
  private feedback(t: 'ok' | 'aviso' | 'malo'): void {
    try {
      navigator.vibrate?.(t === 'ok' ? [40] : t === 'aviso' ? [60, 60, 60] : [200]);
    } catch {
      /* sin vibración */
    }
    if (!this.sonido()) return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const nota = (f: number, ini: number, dur: number): void => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.value = 0.08;
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + ini);
        o.stop(ctx.currentTime + ini + dur);
      };
      if (t === 'ok') { nota(880, 0, 0.12); nota(1175, 0.13, 0.14); }
      else if (t === 'aviso') { nota(660, 0, 0.15); nota(660, 0.2, 0.15); }
      else nota(220, 0, 0.35);
      setTimeout(() => void ctx.close(), 800);
    } catch {
      /* sin audio */
    }
  }
}
