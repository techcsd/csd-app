import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { ToastService } from '../../../../core/services/toast.service';
import { NetworkService } from '../../../../core/services/network.service';
import { CameraService } from '../../../../core/services/camera.service';
import { ExportService } from '../../../../core/services/export.service';
import { UserContextService } from '../../../../core/services/user-context.service';
import {
  PersonalDocumentosService,
  PreparacionDoc,
  SolicitudAseguramiento,
  CLAVES_DE_FICHA,
  etiquetaDeClave,
} from '../../../../core/services/personal-documentos.service';
import {
  PERSONAL_DOC_ESTADO_LABEL,
  PERSONAL_DOC_LABEL,
  PersonalDocCategoria,
  PersonalDocEstado,
  PersonalDocumento,
  PersonalObra,
  ASEGURAMIENTO_ESTADO_LABEL,
  AseguramientoSolicitudEstado,
} from '../../../../core/models/personal-obra.model';
import { PhotoViewerService } from '../../../../shared/ui/photo-viewer/photo-viewer.service';
import { formatFechaMedia } from '../../../../core/util/fecha';

const CATEGORIAS: PersonalDocCategoria[] = ['contrato_obra', 'descargo_csd', 'descargo_maestro', 'carta_renuncia'];

/**
 * EJ6 (app) — «Documentos legales» y «Aseguramiento» del expediente de personal de obra.
 * Generar el Word real lleno (sin red no se puede: baja la plantilla), compartirlo, subir la copia
 * firmada (cámara/PDF; por el outbox, funciona sin señal) y seguir/responder la solicitud de póliza.
 * La bandeja completa de Yonairy es solo web (RRHH › Aseguramiento).
 */
@Component({
  selector: 'app-personal-legal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './personal-legal.html',
  styleUrl: './personal-legal.scss',
})
export class PersonalLegal implements OnInit {
  private docs = inject(PersonalDocumentosService);
  private toast = inject(ToastService);
  private network = inject(NetworkService);
  private camera = inject(CameraService);
  private exporter = inject(ExportService);
  private ctx = inject(UserContextService);
  private i18n = inject(I18nService);
  private viewer = inject(PhotoViewerService);

  personal = input.required<PersonalObra>();
  /** Quien puede crear/gestionar el personal de esta obra. */
  puedeGestionar = input(false);

  readonly categorias = CATEGORIAS;
  readonly docLabel = PERSONAL_DOC_LABEL;
  readonly fmtFecha = formatFechaMedia;
  readonly etiqueta = etiquetaDeClave;

  documentos = signal<PersonalDocumento[]>([]);
  solicitudes = signal<SolicitudAseguramiento[]>([]);
  busy = signal<string | null>(null);

  // Panel «Generar»
  generando = signal<{ categoria: PersonalDocCategoria; prep: PreparacionDoc } | null>(null);
  valoresExtra = signal<Record<string, string>>({});
  guardarEnFicha = signal(true);
  autoLlenos = computed(() => {
    const g = this.generando();
    return g ? [...new Set(g.prep.huecos)].filter((k) => !!g.prep.auto[k]).length : 0;
  });

  // Responder lo que falta
  respuesta = signal('');

  ultimaDe = (cat: PersonalDocCategoria): PersonalDocumento | null =>
    this.documentos().find((d) => d.categoria === cat && d.estado !== 'anulado') ?? null;

  estadoTxt(cat: PersonalDocCategoria): string {
    const e: PersonalDocEstado | 'no_generado' = this.ultimaDe(cat)?.estado ?? 'no_generado';
    return this.i18n.t(PERSONAL_DOC_ESTADO_LABEL[e]);
  }
  estadoClave(cat: PersonalDocCategoria): string {
    return this.ultimaDe(cat)?.estado ?? 'no_generado';
  }

  solicitudAlta = computed(() => this.solicitudes().find((s) => s.tipo === 'alta') ?? null);
  solicitudBaja = computed(() => this.solicitudes().find((s) => s.tipo === 'baja' && s.estado !== 'dado_de_baja') ?? null);
  asegLabel(estado: string): string {
    return this.i18n.t(ASEGURAMIENTO_ESTADO_LABEL[estado as AseguramientoSolicitudEstado] ?? estado);
  }

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  private async cargar(): Promise<void> {
    const id = this.personal().id;
    const [d, s] = await Promise.all([
      this.docs.listar(id).catch(() => [] as PersonalDocumento[]),
      this.docs.solicitudesDe(id).catch(() => [] as SolicitudAseguramiento[]),
    ]);
    this.documentos.set(d);
    this.solicitudes.set(s);
  }

  // ── Generar ───────────────────────────────────────────────────────────────────
  async abrirGenerar(cat: PersonalDocCategoria): Promise<void> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para generar el documento.'));
      return;
    }
    this.busy.set(cat);
    try {
      const prep = await this.docs.preparar(this.personal(), cat);
      this.valoresExtra.set({});
      this.guardarEnFicha.set(true);
      this.generando.set({ categoria: cat, prep });
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo preparar el documento.'));
    } finally {
      this.busy.set(null);
    }
  }

  cancelarGenerar(): void {
    this.generando.set(null);
  }

  setExtra(clave: string, v: string): void {
    this.valoresExtra.update((m) => ({ ...m, [clave]: v }));
  }

  /** ¿Alguno de los datos pedidos se guarda en la ficha (domicilio/tarifa)? */
  hayDatoDeFicha = computed(() => {
    const g = this.generando();
    return !!g && g.prep.faltantes.some((k) => k in CLAVES_DE_FICHA);
  });

  faltaAlgoObligatorio = computed(() => {
    const g = this.generando();
    if (!g) return false;
    const x = this.valoresExtra();
    return g.prep.faltantes.some((k) => !(x[k] ?? '').trim());
  });

  async confirmarGenerar(): Promise<void> {
    const g = this.generando();
    if (!g || this.busy()) return;
    this.busy.set(g.categoria);
    try {
      const { doc, bytes } = await this.docs.generar(
        this.personal(),
        g.prep,
        this.valoresExtra(),
        this.guardarEnFicha(),
        this.ctx.profile()?.id ?? null,
      );
      this.documentos.update((l) => [doc, ...l]);
      this.generando.set(null);
      await this.compartirBytes(bytes, doc);
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo generar el documento.'));
    } finally {
      this.busy.set(null);
    }
  }

  private nombreArchivo(doc: PersonalDocumento, ext: string): string {
    const p = this.personal();
    return `${doc.categoria}-${p.nombre}`.replace(/[^a-z0-9-]/gi, '') + `.${ext}`;
  }

  private async compartirBytes(bytes: Uint8Array, doc: PersonalDocumento): Promise<void> {
    const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const res = await this.exporter.shareRaw(new Blob([bytes as BlobPart], { type: mime }), this.nombreArchivo(doc, 'docx'), mime, this.i18n.t(PERSONAL_DOC_LABEL[doc.categoria as PersonalDocCategoria] ?? 'Documento'));
    if (res.fallback) this.toast.success(this.i18n.t('Documento descargado. Imprímelo desde tus descargas.'));
  }

  // ── Compartir / por firmar ────────────────────────────────────────────────────────────
  async compartir(doc: PersonalDocumento): Promise<void> {
    if (!doc.docx_path || this.busy()) return;
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para compartir.'));
      return;
    }
    this.busy.set(doc.id);
    try {
      const blob = await this.docs.descargar(doc.docx_path);
      await this.compartirBytes(new Uint8Array(await blob.arrayBuffer()), doc);
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo compartir.'));
    } finally {
      this.busy.set(null);
    }
  }

  async porFirmar(doc: PersonalDocumento): Promise<void> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión.'));
      return;
    }
    try {
      await this.docs.marcarPorFirmar(doc);
      this.documentos.update((l) => l.map((d) => (d.id === doc.id ? { ...d, estado: 'por_firmar' } : d)));
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo actualizar.'));
    }
  }

  // ── Copia firmada (cámara con recorte o PDF) — funciona sin señal por el outbox ───────────────
  async subirFirmado(doc: PersonalDocumento, origen: 'camara' | 'archivo'): Promise<void> {
    if (this.busy()) return;
    this.busy.set(doc.id);
    try {
      const cap = origen === 'camara' ? await this.camera.takeDocumentPhoto() : await this.camera.pickDocument();
      if (!cap) return;
      await this.docs.enqueueFirmado(doc, this.personal(), cap.blob, cap.ext || 'jpg', this.ctx.profile()?.id ?? null);
      this.documentos.update((l) => l.map((d) => (d.id === doc.id ? { ...d, estado: 'firmado' } : d)));
      this.toast.success(
        this.network.online() ? this.i18n.t('Copia firmada guardada.') : this.i18n.t('Copia firmada guardada — se subirá al reconectar.'),
      );
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo guardar la copia firmada.'));
    } finally {
      this.busy.set(null);
    }
  }

  async verFirmado(doc: PersonalDocumento, ev: Event): Promise<void> {
    if (!doc.firmado_path) {
      this.toast.error(this.i18n.t('La copia firmada todavía se está subiendo.'));
      return;
    }
    this.busy.set(doc.id);
    try {
      const blob = await this.docs.descargar(doc.firmado_path);
      if (blob.type.startsWith('image/') || /\.(jpe?g|png)$/i.test(doc.firmado_path)) {
        this.viewer.open(URL.createObjectURL(blob), ev.currentTarget as HTMLElement);
      } else {
        await this.exporter.shareRaw(blob, this.nombreArchivo(doc, 'pdf'), 'application/pdf', this.i18n.t('Documento firmado'));
      }
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo abrir el archivo.'));
    } finally {
      this.busy.set(null);
    }
  }

  // ── Aseguramiento ────────────────────────────────────────────────────────────────────────
  async pedirAseguramiento(): Promise<void> {
    if (!this.network.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión.'));
      return;
    }
    this.busy.set('aseg');
    try {
      await this.docs.solicitarAseguramiento(this.personal().id, 'alta');
      this.solicitudes.set(await this.docs.solicitudesDe(this.personal().id));
      this.toast.success(this.i18n.t('Aseguramiento pedido. Se avisó a Recursos Humanos.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? this.i18n.t(e.message) : this.i18n.t('No se pudo pedir el aseguramiento.'));
    } finally {
      this.busy.set(null);
    }
  }

  async responder(s: SolicitudAseguramiento): Promise<void> {
    const txt = this.respuesta().trim();
    if (!txt) return;
    await this.docs.enqueueResponder(s.id, this.personal().id, txt);
    this.respuesta.set('');
    this.solicitudes.update((l) => l.map((x) => (x.id === s.id ? { ...x, estado: 'por_asegurar', falta_texto: null } : x)));
    this.toast.success(this.network.online() ? this.i18n.t('Respuesta enviada.') : this.i18n.t('Respuesta guardada — se enviará al reconectar.'));
  }
}
