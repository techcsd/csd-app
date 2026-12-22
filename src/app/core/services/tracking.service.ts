import { effect, inject, Injectable, signal } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';

// AF27 — el plugin no exporta un valor; se registra por nombre (nativo). En web es
// un proxy que lanza "not implemented" → por eso solo se usa tras isNativePlatform().
const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
import { SupabaseService } from './supabase.service';
import { PermissionsService } from './permissions.service';
import { GpsAsistenteService } from './gps-asistente.service';
import { LocalStore } from './local-store.service';
import { NetworkService } from './network.service';
import { ToastService } from './toast.service';
import { ErrorReportService } from './error-report.service';
import { ChoferEstadoService, estadoMeta } from './chofer-estado.service';
import { ConsentService } from './consent.service';
import { UserContextService } from './user-context.service';
import { db, PosicionBuffer } from '../db/app-db';
import { throwSyncError, PermanentSyncError, SyncService } from '../sync/sync.service';

import { I18nService } from '../i18n/i18n.service';
const LEGACY_BUFFER_KEY = 'tracking_buffer'; // AU7 — buffer viejo en LocalStore (se migra a Dexie)
const FLUSH_MS = 45_000; // AF27 — lote cada ~45 s en ruta activa
const MAX_BUFFER = 12; // fuerza flush al llegar a este tamaño
const FLUSH_BATCH = 300; // AU7 — puntos por lote de subida (rutas largas offline)
const BUFFER_MAX_DAYS = 7; // AU7 — se purgan los puntos locales de más de 7 días
const WATCHDOG_MS = 60_000; // AG11 — el watchdog revisa cada minuto
const STALE_FIX_MS = 5 * 60_000; // AG11 — sin fix en 5 min con ruta activa = re-armar
// AS1 — latido de frescura: aunque el chofer esté parado (el watcher con
// distanceFilter no dispara sin movimiento), forzamos un fix cada ~2.5 min para
// que "hace X" y el mapa no se vean congelados (estilo Uber: "actualizado hace Xs").
// También sirve de segunda vía de captura si el watcher nativo se estanca.
const HEARTBEAT_MS = 150_000;
const DEFAULT_DISTANCE_FILTER = 25; // m — override por mi_config_tracking()
// CI5 — último `comparte` conocido (rol/flag) cacheado para decidir offline, cuando
// mi_config_tracking() no responde. El estado del chofer vive en su propio espejo
// local (ChoferEstadoService); juntos deciden si se rastrea sin señal.
const COMPARTE_CACHE_KEY = 'tracking_comparte';

/**
 * AF26/AF27 — ubicación siempre activa + tracking en primer plano.
 *
 * - **Gate por GPS (AF26):** `exigirGps()` bloquea crear/iniciar ruta, crear conduce
 *   y marcar entregas si el GPS está apagado o el permiso revocado, con banner
 *   persistente (`gpsBloqueado`) + telemetría (`registrar_gps_evento`, Y6).
 * - **Tracking (AF27):** durante una ruta activa reporta la posición en PRIMER
 *   PLANO (`watchPosition`), en lotes a `registrar_posiciones` (offline-first: si no
 *   hay señal se acumula en disco y se reintenta al volver).
 *
 * **Foreground service (Android):** usa `@capacitor-community/background-geolocation`
 * — un servicio en primer plano con notificación persistente que sigue reportando
 * la posición aunque la app pase a segundo plano durante una ruta. En web/PWA cae
 * a `watchPosition` (solo con la pestaña activa). ⚠️ device-QA del background real
 * requiere un APK instalado.
 */
@Injectable({ providedIn: 'root' })
export class TrackingService {
  private i18n = inject(I18nService);
  private supabase = inject(SupabaseService);
  private permissions = inject(PermissionsService);
  private gpsAsistente = inject(GpsAsistenteService);
  private store = inject(LocalStore);
  private net = inject(NetworkService);
  private toast = inject(ToastService);
  private errors = inject(ErrorReportService);
  private sync = inject(SyncService);
  private choferEstado = inject(ChoferEstadoService);
  private consent = inject(ConsentService);
  private ctx = inject(UserContextService);

  /** true = GPS apagado o permiso revocado → funciones de transporte bloqueadas. */
  gpsBloqueado = signal(false);
  /** 'permiso' | 'apagado' | '' — para el mensaje del banner. */
  gpsMotivo = signal<'permiso' | 'apagado' | ''>('');
  /** DS-51 — razón de la última comprobación fallida (`timeout` = ubicación encendida pero sin fix/señal). */
  gpsUltimaRazon = signal<string>('');
  rastreando = signal(false);
  /** AG11 — epoch ms del último fix capturado (para el watchdog / indicador). */
  ultimoFix = signal<number | null>(null);
  /** AU7 — puntos GPS locales aún sin subir ("N puntos por sincronizar"). */
  private _pendientesSync = signal(0);
  pendientesSync = this._pendientesSync.asReadonly();
  private watchId: string | null = null; // @capacitor/geolocation (web)
  private bgWatcherId: string | null = null; // background-geolocation (nativo)
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null; // AS1
  private vehiculoActual: string | null = null;
  private rutaActual: string | null = null; // AJ14 — ruta activa a taggear en cada punto
  private ultimaFlushOk = Date.now();
  private ultimaCoord: { lat: number; lng: number; precision: number | null } | null = null; // AS1
  /** AS1 — true cuando el usuario comparte ubicación → el tracking corre en
   *  CONTINUO (todo el turno), no solo durante una ruta formal. Es la raíz del
   *  "dura días para actualizar": antes solo se capturaba dentro de una ruta. */
  private modoContinuo = false;
  /** CI5 — último `comparte` conocido (de mi_config_tracking), cacheado para decidir
   *  offline. Combinado con el estado del chofer: se rastrea solo si comparte Y el
   *  estado está en jornada (≠ inactivo). */
  private comparteCache = false;
  /** AS1 — distanceFilter efectivo (m), configurable desde mi_config_tracking(). */
  private distanceFilter = DEFAULT_DISTANCE_FILTER;
  /** AS1 — periodo de flush efectivo (ms), configurable desde el servidor. */
  private flushMs = FLUSH_MS;
  /** AS1 — evita evaluar el modo continuo dos veces en paralelo. */
  private evaluando = false;
  /** true mientras un re-arranque del watchdog está en curso (evita solaparlos). */
  private rearmando = false;
  /** BI4 — re-armados consecutivos SIN que llegue un fix. Tras MAX el watchdog DESISTE
   *  (deja de re-armar y de reportar): un watcher que nunca va a entregar un fix
   *  (PWA con permiso 'prompt' nunca concedido) NO es telemetría, es un bucle infinito
   *  de ~12 reportes/hora por dispositivo. Se resetea a 0 cuando por fin llega un fix. */
  private watchdogReintentosSinFix = 0;
  private static readonly WATCHDOG_MAX_REINTENTOS = 3;
  private watchdogDesistio = false;
  /** QA-10 — true mientras un flush está en vuelo (evita solapar dos envíos). */
  private flushing = false;
  /** QA-10 — se pidió un flush mientras había uno en vuelo → re-ejecutar al terminar. */
  private flushAgain = false;
  /** DM-26 — "lote venenoso": el mismo lote-cabeza (por su primer seq) rechazado por
   *  datos/referencia inválidos N veces seguidas. Da margen (3 intentos en flushes
   *  sucesivos) antes de descartarlo, por si el rechazo era transitorio mal clasificado. */
  private loteVenenosoSeq: number | null = null;
  private loteVenenosoIntentos = 0;
  private static readonly LOTE_VENENOSO_MAX_INTENTOS = 3;

  constructor() {
    void this.bootBuffer();
    // Al recuperar señal, intenta drenar las posiciones acumuladas.
    effect(() => {
      if (this.net.online()) void this.flush();
    });
    // CI5 — EL ESTADO DEL CHOFER MANDA SOBRE EL GPS. Reacciona a cada cambio de
    // estado: Inactivo apaga el rastreo de inmediato (funciona offline, es lo que
    // exigen las tiendas); volver a un estado de jornada lo re-evalúa (arranca si
    // comparte). No arranca nada por sí solo si nunca se compartió.
    effect(() => {
      const e = this.choferEstado.estado();
      const consentido = this.consent.ubicacionFondo(); // re-evalúa al conceder/revocar
      if (e === 'inactivo' || consentido === false) {
        if (this.modoContinuo || this.rastreando()) {
          this.modoContinuo = false;
          void this.detenerTracking();
        }
      } else if (this.comparteCache) {
        void this.evaluarModoContinuo();
      }
    });
  }

  /** CI5 — ¿el chofer está en jornada? (cualquier estado menos Inactivo). */
  private estadoEnJornada(): boolean {
    return this.choferEstado.estado() !== 'inactivo';
  }

  /**
   * AU7 — arranque del buffer offline (Dexie): migra el buffer viejo de LocalStore
   * (si quedó de una versión anterior), purga los puntos de más de 7 días y publica
   * el conteo "por sincronizar". Best-effort: nunca rompe el arranque de la app.
   */
  private async bootBuffer(): Promise<void> {
    try {
      this.comparteCache = (await this.store.get(COMPARTE_CACHE_KEY)) === '1'; // CI5
      await this.migrarBufferLegacy();
      await this.purgarViejos();
      await this.refrescarPendientes();
    } catch {
      /* best-effort */
    }
  }

  /** AU7 — trae a Dexie el buffer que versiones previas guardaban en LocalStore. */
  private async migrarBufferLegacy(): Promise<void> {
    const raw = await this.store.get(LEGACY_BUFFER_KEY);
    if (!raw) return;
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) {
        await db.posiciones.bulkAdd(
          (arr as PosicionBuffer[]).map((p) => ({
            lat: p.lat, lng: p.lng, precision: p.precision ?? null, bateria: p.bateria ?? null,
            capturado_en: p.capturado_en, vehiculo_id: p.vehiculo_id ?? null, ruta_id: p.ruta_id ?? null,
          })),
        );
      }
    } catch {
      /* dato corrupto: se descarta */
    }
    await this.store.remove(LEGACY_BUFFER_KEY);
  }

  /** AU7 — descarta puntos locales de más de BUFFER_MAX_DAYS (ISO ordena lexicográfico). */
  private async purgarViejos(): Promise<void> {
    const corte = new Date(Date.now() - BUFFER_MAX_DAYS * 86_400_000).toISOString();
    await db.posiciones.where('capturado_en').below(corte).delete();
  }

  private async refrescarPendientes(): Promise<void> {
    try {
      this._pendientesSync.set(await db.posiciones.count());
    } catch {
      /* ignore */
    }
  }

  // ── AF26 — gate por GPS ─────────────────────────────────────────────────────

  /**
   * Revisa el estado del GPS/permiso y actualiza el banner. Devuelve true si el GPS
   * está OK. Registra el evento (apagado/reactivado/permiso revocado) en telemetría.
   */
  async revisarGps(): Promise<boolean> {
    const estabaBloqueado = this.gpsBloqueado();
    const r = await this.permissions.getPosition({ highAccuracy: true, timeout: 12000 });
    this.gpsUltimaRazon.set(r.ok ? '' : r.reason);
    if (r.ok) {
      if (estabaBloqueado) {
        this.gpsBloqueado.set(false);
        this.gpsMotivo.set('');
        void this.logEvento('gps_reactivado');
      }
      return true;
    }
    // Permiso concedido y ubicación encendida pero sin posición (bajo techo, sin red/satélites): NO es
    // un bloqueo — no se pinta el banner ni se registra «apagado». exigirGps deja pasar y lo registra.
    if (r.reason === 'timeout') {
      if (estabaBloqueado) {
        this.gpsBloqueado.set(false);
        this.gpsMotivo.set('');
      }
      return false;
    }
    // Bloqueado: distinguir permiso vs GPS del sistema apagado.
    const motivo = r.reason === 'denied' || r.reason === 'denied-permanent' ? 'permiso' : 'apagado';
    this.gpsBloqueado.set(true);
    this.gpsMotivo.set(motivo);
    if (!estabaBloqueado) {
      void this.logEvento(motivo === 'permiso' ? 'permiso_revocado' : 'gps_apagado', r.reason);
    }
    return false;
  }

  /**
   * AF26 — exige GPS para una acción de transporte (crear/iniciar ruta, crear
   * conduce, marcar entrega). Si está bloqueado: avisa (con acción "Abrir ajustes"),
   * registra que se intentó operar sin GPS y devuelve false.
   */
  async exigirGps(accion: string): Promise<boolean> {
    if (await this.revisarGps()) return true;
    // Sin señal (permiso y ubicación OK pero sin posición): no se bloquea al chofer, solo se deja constancia.
    if (this.gpsUltimaRazon() === 'timeout') {
      void this.logEvento('operando_sin_gps', `${accion}:sin_senal`);
      return true;
    }
    void this.logEvento('operando_sin_gps', accion);
    // DS-51 — asistente guiado (permiso vs ubicación apagada) en vez de un aviso suelto.
    // Devuelve true si el chofer lo activó y la acción puede continuar en el mismo toque.
    return this.gpsAsistente.mostrar(this.gpsMotivo() === 'permiso' ? 'permiso' : 'apagado');
  }

  /** DS-51 — el chofer decidió no activar el GPS: se guarda por qué (tipo existente + detalle, sin datos personales). */
  registrarRechazoAsistente(clave: string, motivo: string): void {
    void this.logEvento('operando_sin_gps', `asistente_rechazado:${clave}:${motivo}`);
  }

  private async logEvento(
    tipo: 'gps_apagado' | 'gps_reactivado' | 'permiso_revocado' | 'operando_sin_gps',
    detalle?: string,
  ): Promise<void> {
    if (!this.net.online()) return;
    try {
      await this.supabase.client.rpc('registrar_gps_evento', { p_tipo: tipo, p_detalle: detalle ?? null });
    } catch {
      /* best-effort */
    }
  }

  // ── AS1 — tracking continuo (todo el turno) ─────────────────────────────────

  /**
   * AS1 — decide si este usuario debe rastrear en CONTINUO y, de ser así, lo
   * arranca. Se llama al bootear la app y al volver a primer plano. Antes el
   * tracking solo corría dentro de una "ruta activa" formal → si el chofer no
   * creaba una ruta en la app, no reportaba NADA (raíz del "dura días para
   * actualizar", confirmado en `gps_ingesta_log`: 100% de los puntos traían
   * ruta_id). Ahora `mi_config_tracking()` (server) decide por `comparte_ubicacion`
   * (rol chofer_transportista o el override por usuario) y da la cadencia.
   * Idempotente: si ya está rastreando, solo refresca la config.
   */
  async evaluarModoContinuo(): Promise<void> {
    // EM10 — la persona externa de alquiler nunca se rastrea (ni se le pide ubicación ni corre el servicio en segundo plano).
    if (this.ctx.esAlquilerExterno()) return;
    if (this.evaluando) return;
    this.evaluando = true;
    try {
      const { data, error } = await this.supabase.client.rpc('mi_config_tracking');
      const cfg = (data as Array<Record<string, unknown>> | null)?.[0];
      if (error || !cfg) {
        // CI5 — OFFLINE / sin sesión: decide con el espejo local (estado del chofer)
        // + el último `comparte` conocido + el consentimiento de ubicación en fondo.
        // Es lo que permite apagar el GPS sin señal.
        const debe = this.comparteCache && this.estadoEnJornada() && this.consent.ubicacionFondo() === true;
        if (debe && !this.rastreando()) {
          this.modoContinuo = true;
          await this.iniciarTracking(this.vehiculoActual, undefined);
        } else if (!debe && (this.modoContinuo || this.rastreando())) {
          this.modoContinuo = false;
          await this.detenerTracking();
        }
        return;
      }
      // CI5 — cachea `comparte` (rol/flag) para las decisiones offline.
      this.comparteCache = !!cfg['comparte'];
      void this.store.set(COMPARTE_CACHE_KEY, this.comparteCache ? '1' : '0');
      // CI5 — EL ESTADO MANDA: rastrea solo si comparte Y está en jornada (≠ Inactivo)
      // Y el chofer aceptó el aviso de ubicación en segundo plano (prominent
      // disclosure, Play). Preferimos el estado LOCAL (inmediato, offline-first) sobre
      // el `estado` del servidor; `cfg['rastrear']` (= comparte && estado≠inactivo del
      // server) queda como respaldo cuando el espejo local aún no cargó.
      const debeRastrear =
        this.comparteCache && this.estadoEnJornada() && this.consent.ubicacionFondo() === true;
      if (!debeRastrear) {
        if (this.modoContinuo || this.rastreando()) {
          this.modoContinuo = false;
          await this.detenerTracking();
        }
        return;
      }
      this.distanceFilter = Number(cfg['distancia_m']) || DEFAULT_DISTANCE_FILTER;
      this.flushMs = (Number(cfg['flush_seg']) || FLUSH_MS / 1000) * 1000;
      this.modoContinuo = true;
      // Arranca (o mantiene) el tracking sin atarlo a una ruta.
      await this.iniciarTracking(this.vehiculoActual, undefined);
    } catch {
      /* best-effort: nunca romper el arranque de la app */
    } finally {
      this.evaluando = false;
    }
  }

  // ── AF27 — tracking en primer plano ─────────────────────────────────────────

  /** Arranca el reporte de posición. En modo continuo (AS1) corre todo el turno;
   *  con una ruta activa además etiqueta los puntos con la ruta. En nativo usa el
   *  foreground service (sigue en segundo plano); en web, watchPosition. */
  async iniciarTracking(vehiculoId?: string | null, rutaId?: string | null): Promise<void> {
    this.vehiculoActual = vehiculoId ?? null;
    // AJ14 — conserva la ruta previa cuando el re-armado del watchdog no la reenvía.
    if (rutaId !== undefined) this.rutaActual = rutaId;
    if (this.rastreando()) return;
    try {
      if (Capacitor.isNativePlatform()) {
        // Foreground service con notificación persistente (Android).
        this.bgWatcherId = await BackgroundGeolocation.addWatcher(
          {
            // CI5 — la notificación persistente del foreground service nombra el
            // estado actual del chofer (transparencia: el GPS sigue su jornada).
            backgroundMessage: `Estado: ${estadoMeta(this.choferEstado.estado()).label}. Toca para cambiarlo.`,
            backgroundTitle: 'CSD App — ubicación activa',
            requestPermissions: true,
            stale: false,
            distanceFilter: this.distanceFilter,
          },
          (location, error) => {
            if (error) {
              // AG15/DM-26 — el error del watcher nativo (permiso "always" no concedido,
              // servicio detenido por el SO) ya no se traga: a Y6 (rate-limited). El
              // permiso revocado es la causa más común (confirmada por la auditoría
              // DM3) y no es un fallo del sistema — se clasifica 'info' como el resto
              // de denegaciones de GPS (DM-24), no 'tracking'.
              const code = (error as { code?: string }).code ?? null;
              const msg = (error as { message?: string }).message ?? String(error);
              const esPermiso = /not.?authoriz|denied|permission/i.test(`${code ?? ''} ${msg}`);
              // EB/E-02 — el watcher repite el mismo error en cada callback: se reporta UNA vez por
              // sesión y causa (no en bucle), y un permiso quitado es decisión del usuario → info.
              if (this.primeraVezEnSesion(`watcher:${code ?? ''}:${msg}`)) {
                this.errors.report(esPermiso ? 'info' : 'tracking', 'watcher nativo devolvió error', { code, message: msg });
              }
              return;
            }
            if (!location) return;
            void this.push(location.latitude, location.longitude, location.accuracy ?? null);
          },
        );
      } else {
        // PWA/iOS: la Permissions API reporta 'prompt' PARA SIEMPRE en Safari
        // aunque el usuario ya haya concedido (cf. iOS PWA Permissions gotcha), así
        // que exigir === 'granted' impedía arrancar el watch en iPhone. Solo
        // abortamos si está EXPLÍCITAMENTE denegado; en cualquier otro caso dejamos
        // que watchPosition dispare/valide el permiso.
        const st = await this.permissions.checkLocation();
        if (st === 'denied') {
          this.errors.report('tracking', 'watch no arrancó: permiso de ubicación denegado (web)', { st });
          return;
        }
        if (!('geolocation' in navigator)) return;
        this.watchId = await Geolocation.watchPosition(
          { enableHighAccuracy: true, timeout: 30000, maximumAge: 15000 },
          (pos, err) => {
            if (err || !pos) return;
            void this.push(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy ?? null);
          },
        );
      }
      this.rastreando.set(true);
      this.ultimaFlushOk = Date.now();
      if (this.flushTimer) clearInterval(this.flushTimer);
      this.flushTimer = setInterval(() => void this.flush(), this.flushMs);
      this.iniciarWatchdog();
      this.iniciarHeartbeat(); // AS1 — frescura aunque el chofer esté parado
      void this.avisarBateriaUnaVez(); // AK13 — exclusión de optimización de batería (MIUI)
    } catch (e) {
      // AG11 — antes fallaba en silencio ("el tracking simplemente no arranca").
      // Ahora lo reportamos a Y6 para no tener un punto ciego en el arranque.
      this.errors.report('tracking', 'iniciarTracking falló', {
        native: Capacitor.isNativePlatform(),
        msg: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * AK13 — MIUI/OEM agresivos matan el foreground service en background, así que el
   * trayecto se pierde. Una sola vez (por instalación) avisamos al chofer que debe
   * excluir la app de la optimización de batería + fijarla en recientes. El prompt
   * nativo real (ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS) requiere un plugin
   * nativo; hasta tenerlo, guiamos con instrucciones claras (config manual).
   */
  private async avisarBateriaUnaVez(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    // Flags en LocalStore (Preferences en nativo → SOBREVIVEN a las actualizaciones
    // del APK; no se re-piden en cada ingreso). AT-batería.
    const KEY_ASKED = 'tracking_bateria_avisado';
    const KEY_GRANTED = 'tracking_bateria_concedida';

    // Solo llegamos aquí cuando el usuario COMPARTE ubicación (iniciarTracking se
    // dispara desde evaluarModoContinuo con comparte=true) → el permiso se pide
    // únicamente a quienes rastrean (AO6).
    if (await this.permissions.isIgnoringBattery()) {
      // Ya excluida: recuerda que estuvo concedida para detectar una revocación futura.
      try {
        await this.store.set(KEY_GRANTED, '1');
      } catch {
        /* best-effort */
      }
      return;
    }

    // No está excluida. Decidimos si pedirla:
    //  - fresca (nunca preguntada) → pedir una vez;
    //  - estuvo concedida y el SO la revocó → volver a pedir;
    //  - ya se preguntó y el usuario no la dio → NO insistir en cada ingreso.
    let debePedir = false;
    try {
      const concedidaAntes = (await this.store.get(KEY_GRANTED)) === '1';
      const yaPreguntada = (await this.store.get(KEY_ASKED)) === '1';
      if (concedidaAntes) {
        debePedir = true; // el SO la revocó → re-pedir
        await this.store.remove(KEY_GRANTED);
      } else if (!yaPreguntada) {
        debePedir = true; // primer ingreso → pedir una vez
      }
      if (debePedir) await this.store.set(KEY_ASKED, '1');
    } catch {
      // Si el store falla, pedimos igual (sin persistir el estado).
      debePedir = true;
    }
    if (!debePedir) return;

    // Diálogo nativo real (ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS) tras el toast.
    this.toast.withAction(
      this.i18n.t('Para que tu ubicación se reporte con la pantalla apagada, permite que la app funcione sin restricción de batería.'),
      { label: this.i18n.t('Permitir'), run: () => void this.permissions.requestIgnoreBattery() },
      'info',
      12000,
    );
  }

  /**
   * AG11 — reanuda el tracking si hay una ruta activa y no está corriendo (p. ej.
   * la app se reabrió a mitad de ruta o el SO mató el proceso). Idempotente.
   */
  resumirSiRutaActiva(vehiculoId?: string | null, rutaId?: string | null): void {
    if (this.rastreando()) {
      // Ya corre: solo refresca el vehículo/ruta si llegó uno mejor.
      if (vehiculoId && !this.vehiculoActual) this.vehiculoActual = vehiculoId;
      if (rutaId && !this.rutaActual) this.rutaActual = rutaId;
      return;
    }
    void this.iniciarTracking(vehiculoId ?? null, rutaId ?? null);
  }

  /**
   * Al completar/cancelar una ruta. En modo continuo (AS1, chofer que comparte
   * ubicación) NO se detiene el tracking: solo se quita la etiqueta de ruta y se
   * drena el lote — el chofer se sigue rastreando durante el turno. Solo se detiene
   * de verdad cuando el usuario NO comparte ubicación (oficina) o al cerrar sesión.
   */
  async detenerTracking(): Promise<void> {
    if (this.modoContinuo) {
      this.rutaActual = null; // la ruta terminó, el tracking continúa
      await this.flush();
      return;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.bgWatcherId != null) {
      try {
        await BackgroundGeolocation.removeWatcher({ id: this.bgWatcherId });
      } catch {
        /* ignore */
      }
      this.bgWatcherId = null;
    }
    if (this.watchId != null) {
      try {
        await Geolocation.clearWatch({ id: this.watchId });
      } catch {
        /* ignore */
      }
      this.watchId = null;
    }
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.rastreando.set(false);
    this.rutaActual = null; // AJ14 — la ruta terminó
    await this.flush();
  }

  /** AU7 — fuerza un intento de subir el buffer offline ("N por sincronizar"). */
  async sincronizarAhora(): Promise<void> {
    await this.flush();
    await this.refrescarPendientes();
  }

  /** AS1 — apaga el tracking por completo (cierre de sesión / usuario sin permiso). */
  async apagar(): Promise<void> {
    this.modoContinuo = false;
    await this.detenerTracking();
  }

  private async push(lat: number, lng: number, precision: number | null): Promise<void> {
    // AU7 — persiste SIEMPRE a Dexie (nunca depende de la red). La subida es un
    // batch aparte (flush) que corre cuando hay conexión.
    try {
      await db.posiciones.add({
        lat,
        lng,
        precision,
        bateria: await this.bateria(),
        capturado_en: new Date().toISOString(),
        vehiculo_id: this.vehiculoActual,
        ruta_id: this.rutaActual,
      });
      this._pendientesSync.update((n) => n + 1);
    } catch {
      /* IndexedDB no disponible: el fix se pierde solo en el caso extremo de no poder escribir */
    }
    this.ultimoFix.set(Date.now());
    // BI4 — llegó un fix real: el watcher SÍ funciona → resetear el contador de
    // desistimiento del watchdog (vuelve a vigilar con normalidad).
    this.watchdogReintentosSinFix = 0;
    this.watchdogDesistio = false;
    this.ultimaCoord = { lat, lng, precision }; // AS1 — para el latido de frescura
    if (this._pendientesSync() >= MAX_BUFFER) void this.flush();
  }

  // ── AS1 — latido de frescura ────────────────────────────────────────────────

  private iniciarHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => void this.heartbeatTick(), HEARTBEAT_MS);
  }

  /**
   * AS1 — si no llegó un fix nuevo del watcher (chofer parado: distanceFilter no
   * dispara), fuerza uno para que la última posición y el "hace X" se refresquen.
   * Si el fix falla, re-empuja la última coord con timestamp nuevo (heartbeat) —
   * no mueve el marcador, solo actualiza la frescura.
   */
  private async heartbeatTick(): Promise<void> {
    if (!this.rastreando()) return;
    const last = this.ultimoFix();
    // Solo si hace rato que no hay un fix del watcher (evita spam en movimiento).
    if (last != null && Date.now() - last < HEARTBEAT_MS - 5_000) return;
    try {
      const r = await this.permissions.getPosition({ highAccuracy: true, timeout: 20_000 });
      if (r.ok) {
        await this.push(r.lat, r.lng, null);
        return;
      }
    } catch {
      /* cae al re-empuje de la última coord */
    }
    if (this.ultimaCoord) {
      await this.push(this.ultimaCoord.lat, this.ultimaCoord.lng, this.ultimaCoord.precision);
    }
  }

  /**
   * AU7 — sube el buffer de Dexie a `registrar_posiciones` por LOTES (FIFO por seq),
   * borrando cada lote solo tras confirmarse. Offline-first: sin señal no hace nada
   * y reintenta luego; el server acepta timestamps viejos (buffer offline) y
   * re-consolida el recorrido del día. Single-flight (QA-10).
   */
  /** F2 — clasifica por qué el servidor rechazó un lote de posiciones. */
  private causaRechazoLote(error: { code?: string; message?: string; status?: number }, permanente: boolean, kind: string | null): string {
    const code = String(error.code ?? '');
    const msg = error.message ?? '';
    if (/jwt|expired|not authenticated|invalid claim/i.test(msg) || error.status === 401 && !/^42/.test(code)) return 'sesion';
    if (kind === 'permiso' || /^42501/.test(code) || /row-level security/i.test(msg)) return 'rls_permiso';
    if (permanente) return 'carga_invalida';
    return 'transitorio';
  }

  /** EB — true solo la 1ª vez que se ve esta clave en la sesión (evita reportar en bucle). */
  private readonly vistosSesion = new Set<string>();
  private primeraVezEnSesion(clave: string): boolean {
    if (this.vistosSesion.has(clave)) return false;
    this.vistosSesion.add(clave);
    return true;
  }

  private async flush(): Promise<void> {
    if (!this.net.online()) return;
    if (this.flushing) {
      this.flushAgain = true;
      return;
    }
    this.flushing = true;
    try {
      // DM-26 — refresca el token ANTES de subir (mismo patrón BN1c del outbox
      // principal): evita el rechazo transitorio por sesión vencida en vez de
      // reaccionar a él después de que el RPC ya lo rechazó.
      await this.sync.ensureFreshSession();
      // Drena en varios lotes mientras queden puntos y haya señal.
      for (;;) {
        const lote = await db.posiciones.orderBy('seq').limit(FLUSH_BATCH).toArray();
        if (!lote.length) break;
        const { error } = await this.supabase.client.rpc('registrar_posiciones', {
          p_posiciones: lote.map((p) => ({
            lat: p.lat,
            lng: p.lng,
            precision: p.precision,
            bateria: p.bateria,
            capturado_en: p.capturado_en,
            vehiculo_id: p.vehiculo_id,
            ruta_id: p.ruta_id ?? null,
          })),
        });
        if (error) {
          // DH15 — un rechazo PERMANENTE (datos inválidos, regla del servidor, firma
          // desactualizada) nunca se arregla reintentando. `throwSyncError` clasifica
          // por SQLSTATE (mismo contrato BG1 del outbox).
          let permanente = false;
          let kind: string | null = null;
          try {
            throwSyncError(error);
          } catch (e) {
            permanente = e instanceof PermanentSyncError;
            kind = e instanceof PermanentSyncError ? e.kind : null;
          }
          // EB/E-03 — causa legible y reporte ÚNICO por sesión y causa (antes: uno por flush y por
          // lote → 240 reportes de la misma firma). Sesión vencida y fallos transitorios se reintentan
          // solos: son 'info', no un fallo del sistema; RLS y carga inválida sí son 'tracking'.
          const causa = this.causaRechazoLote(error, permanente, kind);
          if (this.primeraVezEnSesion(`lote:${causa}:${error.code ?? ''}`)) {
            this.errors.report(causa === 'sesion' || causa === 'transitorio' ? 'info' : 'tracking', 'registrar_posiciones rechazó el lote', {
              code: error.code,
              message: error.message,
              lote: lote.length,
              permanente,
              kind,
              causa,
            });
          }
          if (!permanente) return; // transitorio (incl. 401 ya refrescado arriba): conserva el buffer

          // DM-26 — 'permiso' (RLS) no tiene "intento 3" que lo vaya a arreglar: es un
          // fix server-side, no un dato corregible reintentando. Se descarta directo.
          if (kind === 'permiso') {
            await db.posiciones.bulkDelete(lote.map((p) => p.seq!).filter((s) => s != null));
            this.loteVenenosoSeq = null;
            this.loteVenenosoIntentos = 0;
            continue;
          }

          // DM-26 — carga inválida: da 3 intentos (en flushes sucesivos) al MISMO
          // lote-cabeza antes de descartarlo como venenoso, por si el rechazo fue un
          // falso-permanente pasajero. Se identifica por su primer `seq` (nada cambia
          // en Dexie entre intentos, así que el lote vuelto a leer es el mismo).
          const cabezaSeq = lote[0]?.seq ?? null;
          if (this.loteVenenosoSeq === cabezaSeq) {
            this.loteVenenosoIntentos++;
          } else {
            this.loteVenenosoSeq = cabezaSeq;
            this.loteVenenosoIntentos = 1;
          }
          if (this.loteVenenosoIntentos < TrackingService.LOTE_VENENOSO_MAX_INTENTOS) {
            return; // conserva el buffer; lo reintenta el próximo flush
          }
          this.errors.report('tracking', 'lote de posiciones descartado tras 3 intentos', {
            code: error.code,
            kind,
            lote: lote.length,
          });
          await db.posiciones.bulkDelete(lote.map((p) => p.seq!).filter((s) => s != null));
          this.loteVenenosoSeq = null;
          this.loteVenenosoIntentos = 0;
          continue; // descartado: sigue drenando el resto del buffer
        }
        // Borra EXACTAMENTE lo enviado (por seq); los push() concurrentes tienen seq
        // mayor y no entran en este lote → sin drift.
        await db.posiciones.bulkDelete(lote.map((p) => p.seq!).filter((s) => s != null));
        this.ultimaFlushOk = Date.now();
        await this.refrescarPendientes();
        if (!this.net.online()) break;
        if (lote.length < FLUSH_BATCH) break; // no quedaban más
      }
    } catch {
      /* sin señal / error de red → se reintenta (no es un fallo reportable) */
    } finally {
      this.flushing = false;
      if (this.flushAgain) {
        this.flushAgain = false;
        void this.flush();
      }
    }
  }

  /**
   * AG11 — watchdog: cada minuto verifica que, estando "en ruta", el tracking siga
   * entregando fixes. Si lleva demasiado sin un fix nuevo (watcher muerto por el SO,
   * permiso revocado en caliente, etc.), lo reporta a Y6 y RE-ARRANCA el watcher.
   */
  private iniciarWatchdog(): void {
    if (this.watchdogTimer) return;
    this.watchdogTimer = setInterval(() => void this.watchdogTick(), WATCHDOG_MS);
  }

  private async watchdogTick(): Promise<void> {
    if (!this.rastreando() || this.rearmando || this.watchdogDesistio) return;
    const last = this.ultimoFix();
    const sinFixMs = last == null ? Date.now() - this.ultimaFlushOk : Date.now() - last;
    if (sinFixMs < STALE_FIX_MS) return;

    // BI4 — si el permiso de ubicación está denegado o no hay geolocalización, el
    // watcher NO va a entregar nunca: no re-armar ni reportar (log local y desistir).
    const permiso = await this.permissions.checkLocation().catch(() => 'denied' as const);
    const sinGps = permiso === 'denied' || (!Capacitor.isNativePlatform() && !('geolocation' in navigator));

    // BI4 — desistir tras N re-armados consecutivos sin un solo fix (o sin permiso):
    // el mensaje del watchdog deja de EMITIRSE (era el 48% del panel de errores);
    // baja a log local para que el filtro server-side pueda retirarse.
    if (sinGps || this.watchdogReintentosSinFix >= TrackingService.WATCHDOG_MAX_REINTENTOS) {
      this.watchdogDesistio = true;
      console.warn('[tracking] watchdog desiste: sin fix', { sinFixMs, sinGps, reintentos: this.watchdogReintentosSinFix });
      return;
    }

    this.rearmando = true;
    this.watchdogReintentosSinFix++;
    console.warn('[tracking] watchdog re-armando watcher (sin fix)', { sinFixMs, intento: this.watchdogReintentosSinFix });
    try {
      const veh = this.vehiculoActual;
      await this.pararWatchers();
      this.rastreando.set(false);
      await this.iniciarTracking(veh);
    } finally {
      this.rearmando = false;
    }
  }

  /** Detiene solo los watchers (sin tocar timers) — usado por el re-armado. */
  private async pararWatchers(): Promise<void> {
    if (this.bgWatcherId != null) {
      try {
        await BackgroundGeolocation.removeWatcher({ id: this.bgWatcherId });
      } catch {
        /* ignore */
      }
      this.bgWatcherId = null;
    }
    if (this.watchId != null) {
      try {
        await Geolocation.clearWatch({ id: this.watchId });
      } catch {
        /* ignore */
      }
      this.watchId = null;
    }
  }

  private async bateria(): Promise<number | null> {
    try {
      const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
      if (nav.getBattery) {
        const b = await nav.getBattery();
        return Math.round(b.level * 100);
      }
    } catch {
      /* no disponible */
    }
    return null;
  }

}
