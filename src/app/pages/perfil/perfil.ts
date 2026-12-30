import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { esEmailSintetico } from '../../core/util/usuario-email';
import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { environment } from '../../../environments/environment';
import { abrirUrlExterna } from '../../core/utils/abrir-url.util';
import { abrirCsdChat } from '../../core/utils/abrir-csd-chat.util';
import { esChat } from '../../core/producto';
import { UserContextService } from '../../core/services/user-context.service';
import { CompaFlotanteService } from '../../core/services/compa-flotante.service';
import { CabeceraAnimadaService } from '../../core/services/cabecera-animada.service';
import { DashboardSeccionesService } from '../../core/services/dashboard-secciones.service';
import { SessionService } from '../../core/services/session.service';
import { UpdateService } from '../../core/services/update.service';
import { NetworkService } from '../../core/services/network.service';
import { BiometricService } from '../../core/services/biometric.service';
import { WebauthnService } from '../../core/services/webauthn.service';
import { VersionService } from '../../core/services/version.service';
import { ToastService } from '../../core/services/toast.service';
import { MiAgenteService } from '../../core/services/mi-agente.service';
import { RrhhIngresoService } from '../../core/services/rrhh-ingreso.service';
import { BLOQUE_HERRAMIENTAS, IngresoBloque } from '../../core/models/rrhh-ingreso.model';
import { CameraService } from '../../core/services/camera.service';
import { PushService } from '../../core/services/push.service';
import { VehiculosService, VehiculoAutorizado } from '../../core/services/vehiculos.service';
import { formatFecha } from '../../core/util/fecha';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog/confirm-dialog';
import { PoliticasService, DocLegal } from '../../core/services/politicas.service';
import { ConsentService } from '../../core/services/consent.service';
import { PermissionsService } from '../../core/services/permissions.service';
import { NotifHealthService } from '../../core/services/notif-health.service';
import { SupabaseService } from '../../core/services/supabase.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { AvatarEditor } from '../../shared/ui/avatar-editor/avatar-editor';
import { LanguageSelector } from '../../shared/ui/language-selector/language-selector';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ThemeService, ThemePref } from '../../core/services/theme.service';
import { MOTION_DIRECTIVES } from '../../shared/motion';
import { PhotoViewerService } from '../../shared/ui/photo-viewer/photo-viewer.service';
import { MotionService, MotionPref } from '../../core/services/motion.service';
import { FormsModule } from '@angular/forms';

/** Profile / settings: identity, app version, update check, logout. */
@Component({
  selector: 'app-perfil',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog, AvatarEditor, LanguageSelector, TranslatePipe, FormsModule, ...MOTION_DIRECTIVES],
  templateUrl: './perfil.html',
  styleUrl: './perfil.scss',
})
export class PerfilPage {
  protected theme = inject(ThemeService);
  protected motion = inject(MotionService);
  private ctx = inject(UserContextService);
  private flotante = inject(CompaFlotanteService);
  private cabecera = inject(CabeceraAnimadaService);
  private secciones = inject(DashboardSeccionesService);
  private session = inject(SessionService);
  private updates = inject(UpdateService);
  private network = inject(NetworkService);
  private biometric = inject(BiometricService);
  private webauthn = inject(WebauthnService);
  private versionSvc = inject(VersionService);
  private toast = inject(ToastService);
  private camera = inject(CameraService);
  private push = inject(PushService);
  private vehiculos = inject(VehiculosService);
  private politicas = inject(PoliticasService);
  private consent = inject(ConsentService);
  private permissions = inject(PermissionsService);
  private notifHealth = inject(NotifHealthService);
  private supabase = inject(SupabaseService);
  private i18n = inject(I18nService);
  private router = inject(Router);
  private location = inject(Location);
  private miAgente = inject(MiAgenteService);
  private ingresoSvc = inject(RrhhIngresoService);

  /** EO2 — «Tu ingreso»: lo que falta entregar (bloques 1-3) y «Cómo trabajamos aquí» (bloque 4). */
  private ingreso = signal<IngresoBloque[] | null>(null);
  porEntregar = computed(() =>
    (this.ingreso() ?? []).filter((b) => b.bloque !== BLOQUE_HERRAMIENTAS).flatMap((b) => b.items.filter((i) => !i.hecho)),
  );
  herramientas = computed(() => (this.ingreso() ?? []).find((b) => b.bloque === BLOQUE_HERRAMIENTAS)?.items ?? []);
  hayIngreso = computed(() => !!this.ingreso());

  async marcarVisto(id: string): Promise<void> {
    await this.ingresoSvc.marcarVisto(id);
    this.ingreso.update((l) => l?.map((b) => ({ ...b, items: b.items.map((i) => (i.id === id ? { ...i, hecho: true } : i)) })) ?? null);
  }

  /** EK3c — «Avisos de mensajes en»: chat | app | ambas (vive en los ajustes del agente personal). */
  avisosMensajes = signal<'chat' | 'app' | 'ambas'>('chat');

  async cambiarAvisosMensajes(v: string): Promise<void> {
    const nuevo = v === 'app' || v === 'ambas' ? v : 'chat';
    const previo = this.avisosMensajes();
    this.avisosMensajes.set(nuevo);
    if (!(await this.miAgente.guardarAjustes({ avisos_mensajes_en: nuevo }))) {
      this.avisosMensajes.set(previo);
      this.toast.error(this.i18n.t('No pude guardar el ajuste. Intenta con señal.'));
    }
  }
  private photoViewer = inject(PhotoViewerService);

  /** CM5 — abre la foto de perfil en el visor a pantalla completa (crece desde el avatar). */
  verFotoGrande(ev: Event, url: string | null | undefined): void {
    ev.stopPropagation(); // no navegar a "Mi detalle" al tocar la foto
    this.photoViewer.open(url, ev.currentTarget as HTMLElement);
  }

  nombre = this.ctx.nombre;
  telefono = this.ctx.telefono; // AY1
  roles = this.ctx.roles;
  // AY1 — edición self-service de nombre + teléfono.
  editando = signal(false);
  nombreEdit = signal('');
  telefonoEdit = signal('');
  guardandoPerfil = signal(false);
  // AW7 — foto de perfil.
  avatarUrl = this.ctx.miAvatarUrl;
  // BT3 — si la imagen falla al cargar (URL caducada/red), caemos a la inicial en vez
  // de dejar el ícono roto (que se ve como un "logo genérico"). Se resetea al cambiarla.
  avatarFallo = signal(false);
  editorImagen = signal<Blob | null>(null);
  subiendoFoto = signal(false);
  obra = this.ctx.obraActiva;
  isAdmin = () => this.ctx.hasModulo('admin');
  // BV8 — "A mi cargo": ingenieros/encargados (responsables de obra). Gating amplio como
  // Personal de obra; el RPC materiales_a_cargo acota los datos a las obras del usuario.
  puedeVerACargo = computed(
    () =>
      this.ctx.esAdmin() ||
      this.ctx.hasModulo('ingenieria') ||
      this.ctx.hasModulo('proyectos') ||
      this.ctx.puedeVerSubmodulo('proyectos.obras') ||
      this.ctx.puedeVerObra(),
  );
  // BI6 (FASE 5) — un usuario de acceso por cédula (email sintético) puede cambiar su
  // PIN de acceso él mismo. Los de correo real usan el restablecimiento por correo.
  esCedula = computed(() => esEmailSintetico(this.ctx.profile()?.email));
  // BD1 — preferencia por usuario: agrupar el home por sección (off por defecto).
  agrupado = this.ctx.agruparHome;
  agrupadoBusy = signal(false);
  // DJ3 — apagar del todo "Hoy"/"Pulso de obras" del home (on por defecto; además
  // de apagable aquí, son plegables directo en el home sin tocar esta preferencia).
  hoyOculto = this.ctx.homeHoyOculto;
  hoyOcultoBusy = signal(false);
  pulsoOculto = this.ctx.homePulsoOculto;
  pulsoOcultoBusy = signal(false);
  online = this.network.online;
  // DG6 — Compa flotante: burbuja accesible desde cualquier pantalla (on por defecto).
  compaFlotanteOn = this.flotante.activo;
  compaFlotanteBusy = signal(false);
  // BS3 — Apariencia (claro/oscuro/sistema). Nombres/orden alineados con el módulo
  // Configuración de la web. 'sistema' = sigue el tema del teléfono.
  readonly aparienciaOpts: { pref: ThemePref; label: string; icon: string }[] = [
    { pref: 'claro', label: 'Claro', icon: '☀️' },
    { pref: 'oscuro', label: 'Oscuro', icon: '🌙' },
    { pref: 'sistema', label: 'Automático', icon: '📱' },
  ];
  // CJ1 — Animaciones (por dispositivo). Default 'completas'.
  readonly animacionOpts: { pref: MotionPref; label: string; icon: string }[] = [
    { pref: 'completas', label: 'Completas', icon: '✨' },
    { pref: 'reducidas', label: 'Reducidas', icon: '🐢' },
  ];
  version = environment.version;
  versionPublicada = () => this.versionSvc.etiquetaVersion;
  hayNueva = () => this.versionSvc.hayNueva();
  // BU1 F1.2 — Acerca de: entorno + ref corto (+ aviso de push en el build dev).
  entorno = environment.entorno;
  esDev = environment.entorno === 'dev';
  refCorto = (() => {
    try { return new URL(environment.supabaseUrl).hostname.split('.')[0].slice(0, 8); }
    catch { return '—'; }
  })();
  pushDisponible = () => !this.push.soportado || this.push.disponible;
  // CK10 — salud de notificaciones (permiso + canal). Comparte la señal del servicio con
  // la cinta global; aquí la refrescamos al abrir Perfil.
  notifSalud = this.notifHealth.salud;
  probando = signal(false);
  checking = signal(false);
  reparando = signal(false);
  /** CO1 — el SW quedó degradado (instalación fallida repetida / unrecoverable). */
  necesitaReparar = this.updates.necesitaReparar;
  confirmLogout = signal(false);
  // CI3/CI4/CI10 — Privacidad. Consentimiento de IA, ubicación en segundo plano y
  // solicitud de eliminación de cuenta.
  esNativo = Capacitor.isNativePlatform();
  /** EK3 — dentro de CSD Chat no se ofrece «CSD Chat» (ya estás en ella). */
  readonly enChat = esChat();
  abrirChat(): void {
    void abrirCsdChat();
  }
  // CK1/F4 — "Mis vehículos autorizados" (solo chofer privado). Lista cacheada
  // (read-through), renderiza offline con la última autorización conocida.
  esChoferPrivado = computed(() => this.ctx.esChoferPrivado());
  autorizados = signal<VehiculoAutorizado[]>([]);
  autorizadosCargados = signal(false);
  fmtFecha = formatFecha;
  iaPermitida = this.consent.ia;
  ubicacionFondo = this.consent.ubicacionFondo;
  confirmEliminar = signal(false);
  eliminando = signal(false);
  biometriaSoportada = signal(false);
  biometriaOn = signal(false);
  biometriaBusy = signal(false);
  faceIdSoportado = signal(false); // X8 — PWA (Face ID/Touch ID vía WebAuthn)
  faceIdOn = signal(false);
  faceIdBusy = signal(false);

  constructor() {
    if (!this.enChat) void this.ingresoSvc.mio().then((r) => this.ingreso.set(r)).catch(() => undefined);
    void this.loadBiometria();
    // EK3c — preferencia actual de «Avisos de mensajes en» (best-effort; sin contrato queda en «chat»).
    void this.miAgente.panel().then((r) => r.panel && this.avisosMensajes.set(r.panel.ajustes.avisos_mensajes_en));
    // CI10/CI5 — refresca el estado de los consentimientos para la sección Privacidad.
    void this.consent.refrescar('ia');
    void this.consent.refrescar('ubicacion_fondo');
    // CK10 — re-evalúa la salud de notificaciones al entrar (el usuario pudo cambiar
    // ajustes del SO desde la última vez).
    void this.notifHealth.evaluar();
    // CK1/F4 — carga la lista de vehículos autorizados (solo chofer privado). El
    // loader es read-through: al abrir Perfil con señal se re-consulta el servidor,
    // así una autorización/retiro reciente de Flota se refleja al reabrir la pantalla
    // (no hay un tipo de aviso específico para invalidar una pantalla ya abierta).
    if (this.ctx.esChoferPrivado()) void this.cargarAutorizados();
  }

  /** CK1/F4 — carga las autorizaciones vigentes del chofer privado. Best-effort. */
  private async cargarAutorizados(): Promise<void> {
    try {
      this.autorizados.set(await this.vehiculos.misVehiculosAutorizados());
    } catch {
      /* best-effort: sin datos, la sección muestra su estado vacío */
    } finally {
      this.autorizadosCargados.set(true);
    }
  }

  // ── CI3/CI4/CI10 — Privacidad ───────────────────────────────────────────────
  /** Abre una página legal pública (/politicas/*) en el navegador del sistema. */
  abrirPolitica(doc: DocLegal): void {
    void this.politicas.abrir(doc);
  }

  /** CI10 — alterna el permiso del asistente con IA (otorga/revoca). */
  async toggleIa(): Promise<void> {
    if (this.consent.ia() === true) {
      await this.consent.revocar('ia');
      this.toast.success(this.i18n.t('Asistente con IA desactivado.'));
    } else {
      await this.consent.otorgar('ia');
      this.toast.success(this.i18n.t('Asistente con IA activado.'));
    }
  }

  /** CI5 — abre los ajustes de la app para revisar el permiso de ubicación. */
  abrirAjustesUbicacion(): void {
    void this.permissions.openAppSettings();
  }

  // ── CK10 — Notificaciones ─────────────────────────────────────────────────────
  /** Abre los ajustes de la app para activar notificaciones / subir el canal a sonido. */
  activarNotif(): void {
    void this.permissions.openAppSettings();
  }

  /** Lleva a la guía de Soporte con los pasos para teléfonos que matan apps. */
  verGuiaNotif(): void {
    void this.router.navigate(['/soporte'], { queryParams: { seccion: 'notificaciones' } });
  }

  /**
   * CK10 — envía una push de prueba al usuario (`probar_notificacion`) y luego lee la
   * última entrega (`mis_notif_entregas`) para decir en claro si salió. Requiere conexión.
   */
  async probarNotificacion(): Promise<void> {
    if (this.probando()) return;
    if (!this.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para probar las notificaciones.'));
      return;
    }
    this.probando.set(true);
    try {
      const { data, error } = await this.supabase.client.rpc('probar_notificacion');
      if (error) throw new Error(error.message);
      const dispositivos = Number((data as { dispositivos?: number } | null)?.dispositivos ?? 0);
      if (dispositivos === 0) {
        this.toast.show(
          this.i18n.t('No hay un dispositivo registrado para recibir notificaciones.'),
          'info',
          5000,
        );
        return;
      }
      // Dale ~1.2s al servidor para registrar el resultado del envío antes de leerlo.
      await new Promise((r) => setTimeout(r, 1200));
      const { data: entregas } = await this.supabase.client.rpc('mis_notif_entregas', { p_limite: 3 });
      const row = (Array.isArray(entregas) ? entregas[0] : null) as
        | { estado?: string; motivo?: string }
        | null;
      const estado = this.humanEstadoEntrega(row?.estado ?? null);
      const motivo = row?.motivo ? ` — ${this.humanMotivoEntrega(row.motivo)}` : '';
      this.toast.show(`${estado}${motivo}. ${this.i18n.t('Si no sonó, toca Activar.')}`, 'info', 6000);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo enviar la notificación de prueba.'));
    } finally {
      this.probando.set(false);
    }
  }

  /** Traduce el `estado` crudo de `mis_notif_entregas` a algo legible en campo. */
  private humanEstadoEntrega(estado: string | null): string {
    switch ((estado ?? '').toLowerCase()) {
      case 'entregada':
      case 'delivered':
        return this.i18n.t('Entregada');
      case 'fallida':
      case 'failed':
      case 'error':
        return this.i18n.t('Falló el envío');
      case 'pendiente':
      case 'pending':
        return this.i18n.t('Pendiente');
      case 'omitida':
      case 'skipped':
        return this.i18n.t('No se envió');
      case 'enviada':
      case 'sent':
      default:
        return this.i18n.t('Enviada');
    }
  }

  /** CK10 — traduce el `motivo` crudo de la traza de `send-push` a algo legible. */
  private humanMotivoEntrega(motivo: string): string {
    const m = motivo.toLowerCase();
    if (m === 'sin_dispositivo') return this.i18n.t('no hay un dispositivo registrado');
    if (m === 'fcm_apagado') return this.i18n.t('las notificaciones están desactivadas en el servidor');
    if (m === 'dev_push_off') return this.i18n.t('este build no envía push');
    if (m === 'token_vencido') return this.i18n.t('el registro del teléfono venció — vuelve a abrir la app');
    if (m.startsWith('error:')) return this.i18n.t('error del servicio de notificaciones');
    return motivo;
  }

  pedirEliminarCuenta(): void {
    this.confirmEliminar.set(true);
  }

  cancelarEliminarCuenta(): void {
    this.confirmEliminar.set(false);
  }

  /** CI4 — crea la solicitud de eliminación (la decide administración en ≤30 días). */
  async confirmarEliminarCuenta(): Promise<void> {
    this.confirmEliminar.set(false);
    this.eliminando.set(true);
    const ok = await this.politicas.solicitarEliminacion('Solicitud desde la app móvil');
    this.eliminando.set(false);
    if (ok) {
      this.toast.success(
        this.i18n.t('Solicitud enviada. Administración la revisará en un máximo de 30 días.'),
      );
    } else {
      this.toast.error(this.i18n.t('No se pudo enviar la solicitud. Revisa tu conexión e inténtalo otra vez.'));
    }
  }

  /** CJ1 — cambia la preferencia de animaciones (por dispositivo). */
  setAnimacion(pref: MotionPref): void {
    this.motion.setPref(pref);
  }

  /** BS3 — cambia la apariencia (claro/oscuro/sistema). Sincroniza con la web. */
  setApariencia(pref: ThemePref): void {
    void this.theme.setPref(pref);
  }

  private async loadBiometria(): Promise<void> {
    this.biometriaSoportada.set(await this.biometric.isSupported());
    this.biometriaOn.set(await this.biometric.isEnabled());
    // X8 — en el PWA (iPhone) el desbloqueo biométrico va por WebAuthn.
    this.faceIdSoportado.set(await this.webauthn.isSupported());
    this.faceIdOn.set(await this.webauthn.isEnabled());
  }

  async toggleFaceId(): Promise<void> {
    if (this.faceIdBusy()) return;
    this.faceIdBusy.set(true);
    try {
      const next = !this.faceIdOn();
      const result = await this.webauthn.setEnabled(next);
      this.faceIdOn.set(result);
      if (next && !result) {
        this.toast.error(this.i18n.t('No se pudo activar Face ID. Inténtalo de nuevo.'));
      } else if (result) {
        this.toast.success(this.i18n.t('Desbloqueo con Face ID activado.'));
      } else {
        this.toast.success(this.i18n.t('Face ID desactivado.'));
      }
    } finally {
      this.faceIdBusy.set(false);
    }
  }

  /**
   * BD1 — alterna el home agrupado por sección (preferencia por usuario, server-side).
   * Requiere conexión (se persiste en el servidor para sobrevivir reinstalaciones y
   * valer en todos los dispositivos del usuario).
   */
  async toggleAgrupado(): Promise<void> {
    if (this.agrupadoBusy()) return;
    if (!this.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cambiar esta preferencia.'));
      return;
    }
    this.agrupadoBusy.set(true);
    try {
      const next = !this.agrupado();
      await this.ctx.setPreferencia('agrupar_home', next);
      this.toast.success(next ? 'Módulos agrupados por sección.' : 'Módulos en cuadrícula (por defecto).');
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'No se pudo guardar la preferencia.');
    } finally {
      this.agrupadoBusy.set(false);
    }
  }

  /** DJ3 — enciende/apaga el bloque "Hoy" del home (preferencia por usuario, server-side). */
  async toggleHoyOculto(): Promise<void> {
    if (this.hoyOcultoBusy()) return;
    if (!this.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cambiar esta preferencia.'));
      return;
    }
    this.hoyOcultoBusy.set(true);
    try {
      const next = !this.hoyOculto();
      await this.ctx.setPreferencia('home_hoy_oculto', next);
      this.toast.success(next ? 'Se ocultó "Hoy" del inicio.' : 'Se volvió a mostrar "Hoy" en el inicio.');
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'No se pudo guardar la preferencia.');
    } finally {
      this.hoyOcultoBusy.set(false);
    }
  }

  /** DJ3 — enciende/apaga el bloque "Pulso de obras" del home (preferencia por usuario, server-side). */
  async togglePulsoOculto(): Promise<void> {
    if (this.pulsoOcultoBusy()) return;
    if (!this.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cambiar esta preferencia.'));
      return;
    }
    this.pulsoOcultoBusy.set(true);
    try {
      const next = !this.pulsoOculto();
      await this.ctx.setPreferencia('home_pulso_oculto', next);
      // EC2 — mismo estado que «Ocultar/Mostrar» del Inicio y que la web (dashboard_ocultos).
      if (next) await this.secciones.ocultar('pulso_obras');
      else await this.secciones.mostrar('pulso_obras');
      this.toast.success(next ? 'Se ocultó "Pulso de obras" del inicio.' : 'Se volvió a mostrar "Pulso de obras" en el inicio.');
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'No se pudo guardar la preferencia.');
    } finally {
      this.pulsoOcultoBusy.set(false);
    }
  }

  /**
   * DG6 — enciende/apaga la burbuja de Compa flotante (preferencia por usuario,
   * server-side, MISMO campo que la web — se apaga en todos los dispositivos).
   */
  // EC5 — «Animaciones de cabecera» (misma preferencia por persona que la web: animaciones_cabecera).
  cabeceraOn = this.cabecera.activa;
  cabeceraBusy = signal(false);
  async toggleCabecera(): Promise<void> {
    if (this.cabeceraBusy()) return;
    if (!this.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cambiar esta preferencia.'));
      return;
    }
    this.cabeceraBusy.set(true);
    try {
      await this.cabecera.setActiva(!this.cabeceraOn());
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo guardar la preferencia.'));
    } finally {
      this.cabeceraBusy.set(false);
    }
  }

  async toggleCompaFlotante(): Promise<void> {
    if (this.compaFlotanteBusy()) return;
    if (!this.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para cambiar esta preferencia.'));
      return;
    }
    this.compaFlotanteBusy.set(true);
    try {
      const next = !this.compaFlotanteOn();
      await this.flotante.setActivo(next);
      this.toast.success(next ? 'Compa flotante activado.' : 'Compa flotante desactivado.');
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'No se pudo guardar la preferencia.');
    } finally {
      this.compaFlotanteBusy.set(false);
    }
  }

  /** X10 — cambiar el BLOQUEO local de la app (PIN de 4 díg del dispositivo). */
  cambiarPin(): void {
    void this.router.navigate(['/auth/pin-change']);
  }

  /** BI6 (FASE 5) — cambiar el PIN de ACCESO (6 díg, servidor) — solo cédula. */
  cambiarPinAcceso(): void {
    void this.router.navigate(['/auth/pin-acceso-change']);
  }

  async toggleBiometria(): Promise<void> {
    if (this.biometriaBusy()) return;
    this.biometriaBusy.set(true);
    try {
      const next = !this.biometriaOn();
      const result = await this.biometric.setEnabled(next);
      this.biometriaOn.set(result);
      if (next && !result) {
        this.toast.error(this.i18n.t('No se pudo activar la biometría. Usa tu huella o rostro registrados.'));
      } else if (result) {
        this.toast.success(this.i18n.t('Desbloqueo por huella / rostro activado.'));
      } else {
        this.toast.success(this.i18n.t('Desbloqueo biométrico desactivado.'));
      }
    } finally {
      this.biometriaBusy.set(false);
    }
  }

  async buscarActualizacion(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    try {
      // V2: the honest source of truth for "is there a newer version" is the
      // published record in SGC — read it FRESH (never the cached value that
      // made this button lie on the APK). Only then fall back to the PWA SW.
      const online = await this.versionSvc.checkFresh();
      if (!online) {
        // Dos causas distintas: sin red de verdad vs. hay red pero el servidor no
        // respondió (visto en un Samsung: datos móviles con QUIC roto, Wi-Fi bien).
        this.toast.error(
          this.i18n.t(
            this.online()
              ? 'No pude conectar con el servidor para ver si hay una versión nueva. Prueba con Wi-Fi u otra red, o más tarde.'
              : 'Sin señal. No pude verificar si hay una versión nueva.',
          ),
        );
        return;
      }
      if (this.versionSvc.hayNueva()) {
        const pub = this.versionSvc.etiquetaVersion;
        this.toast.show(this.i18n.t('Hay una versión nueva ({v}) disponible.', { v: pub }), 'info', 4000);
        void this.router.navigate(['/actualizar']);
        return;
      }
      // No newer published build. On the PWA, still let the service worker pull
      // fresh web assets; on native this just confirms "up to date".
      await this.updates.check();
    } finally {
      this.checking.set(false);
    }
  }

  /** CO1 — "Reparar la app" (solo PWA): desregistra el service worker y borra las
   *  cachés de assets, nunca el outbox (IndexedDB/Dexie). Último recurso cuando la
   *  actualización automática se quedó atascada. */
  /** DX6/F7 — abre la página pública «Instalar la app» de SGC (mismo entorno que esta app). */
  abrirInstalar(): void {
    const web = environment.appUrl.replace('//app-dev.', '//dev.').replace('//app.', '//');
    void abrirUrlExterna(`${web}/instalar`);
  }

  async repararApp(): Promise<void> {
    if (this.esNativo || this.reparando()) return;
    this.reparando.set(true);
    try {
      await this.updates.reparar();
    } finally {
      this.reparando.set(false);
    }
  }

  /** BF4 — abre la bandeja de avisos con las preferencias desplegadas (silenciar
   *  los avisos informativos; los operativos no se pueden silenciar). */
  preferenciasAvisos(): void {
    void this.router.navigate(['/avisos'], { queryParams: { prefs: '1' } });
  }

  enProceso(): void {
    void this.router.navigate(['/en-proceso']);
  }

  reportar(): void {
    void this.router.navigate(['/reportar']);
  }

  soporte(): void {
    void this.router.navigate(['/soporte']);
  }

  /** ED15 — ¿ve el Resumen del día de los agentes de Flota/Inventario? */
  verResumenAgentes = this.ctx.verResumenAgentes;

  resumenAgentes(): void {
    void this.router.navigate(['/resumen-dia']);
  }

  /** CR1 — Perfil › Claude (estado de la conexión + borradores pendientes). */
  claudeConector(): void {
    void this.router.navigate(['/perfil/claude']);
  }

  /** DM1 — módulo Claude (Setup, skills por rol, crear, encuesta). */
  claudeModulo(): void {
    void this.router.navigate(['/claude']);
  }

  /** Z26 — el encabezado (avatar + nombre + rol) abre el detalle de mi propio usuario. */
  verMiDetalle(): void {
    void this.router.navigate(['/perfil/mi-detalle']);
  }

  /** BV8 — "Materiales a mi cargo" (ingenieros/encargados). */
  aMiCargo(): void {
    void this.router.navigate(['/perfil/a-mi-cargo']);
  }

  /** AW7 — elegir una foto de perfil → editor (recorte circular) → subir. */
  async cambiarMiFoto(desde: 'camara' | 'galeria'): Promise<void> {
    if (this.subiendoFoto()) return;
    const foto =
      desde === 'camara' ? await this.camera.takePhoto() : (await this.camera.pickFromGallery(1))[0] ?? null;
    if (!foto) return;
    this.editorImagen.set(foto.blob);
  }
  async onFotoEditada(blob: Blob): Promise<void> {
    this.editorImagen.set(null);
    this.subiendoFoto.set(true);
    try {
      await this.ctx.actualizarMiAvatar(blob);
      this.avatarFallo.set(false); // BT3 — nueva foto: reintenta mostrarla
      this.toast.success(this.i18n.t('Foto de perfil actualizada.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'No se pudo actualizar la foto.');
    } finally {
      this.subiendoFoto.set(false);
    }
  }
  onFotoCancel(): void {
    this.editorImagen.set(null);
  }

  /** AY1 — abre el modo edición de mi perfil (nombre + teléfono). */
  editarPerfil(): void {
    this.nombreEdit.set(this.nombre());
    this.telefonoEdit.set(this.telefono());
    this.editando.set(true);
  }
  cancelarEdicion(): void {
    this.editando.set(false);
  }
  async guardarPerfil(): Promise<void> {
    if (this.guardandoPerfil()) return;
    if (!this.nombreEdit().trim()) {
      this.toast.error(this.i18n.t('El nombre no puede quedar vacío.'));
      return;
    }
    if (!this.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para actualizar tu perfil.'));
      return;
    }
    this.guardandoPerfil.set(true);
    try {
      await this.ctx.actualizarMiPerfil(this.nombreEdit().trim(), this.telefonoEdit().trim());
      this.toast.success(this.i18n.t('Perfil actualizado.'));
      this.editando.set(false);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : 'No se pudo actualizar el perfil.');
    } finally {
      this.guardandoPerfil.set(false);
    }
  }

  /** Z24 — abrir la web del SGC en el navegador del sistema.
   *  Nativo → AppLauncher; web/PWA (o si falla) → window.open '_system'.
   *  Mismo patrón probado que conduces.ts comoLlegar(). */
  async abrirWeb(): Promise<void> {
    const url = environment.appUrl;
    if (Capacitor.isNativePlatform()) {
      try {
        await AppLauncher.openUrl({ url });
        return;
      } catch {
        /* cae al fallback window.open */
      }
    }
    window.open(url, '_system');
  }

  admin(): void {
    void this.router.navigate(['/admin']);
  }

  /** Ask before signing out — a stray tap in the field shouldn't kick the user
   *  out and force a full password + PIN re-setup. */
  pedirCerrarSesion(): void {
    this.confirmLogout.set(true);
  }

  cancelarCerrarSesion(): void {
    this.confirmLogout.set(false);
  }

  async logout(): Promise<void> {
    this.confirmLogout.set(false);
    await this.session.logout();
    await this.router.navigate(['/auth/login']);
  }

  back(): void {
    this.location.back();
  }
}
