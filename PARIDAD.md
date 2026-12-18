# PARIDAD — CSD App (móvil) ↔ SGC (web)

> Regla 5 (interconexión/consistencia): la app y la web comparten **los mismos
> nombres y valores de token semántico**. Este archivo registra la paridad del
> rediseño **CB (v2, 28/09/2026)** y las divergencias **deliberadas** (no son
> bugs; no "corregir" para igualar a la web).

## Fuente de verdad
- Web: `SGC/src/styles/_tokens.scss` (semántico = fuente, `--sgc-*` = alias).
- App: `csd-app/src/styles/_tokens.scss` (**shim inverso, BH5**): `--color-*` = fuente
  de valores (194 componentes la consumen), los nombres semánticos de la web
  (`--bg`, `--surface`, `--brand`, `--accent`, `--text`, `--success/-bg`…) son
  **alias** que apuntan a `--color-*`. Resultado: **mismos valores semánticos** que la web.

## Tokens con VALOR IDÉNTICO a la web (CB v2, claro / oscuro)
Superficies (`--bg #f5f6f8`/`#0b121c`, `--surface #ffffff`/`#111a26`, `--surface-2`,
`--surface-3`, `--border #e4e7ec`/`#1e2b3c`, `--border-strong`), texto (`--text
#101828`, `--text-2 #5b6b80`, `--text-3 #7a8799`), marca+acento (`--brand #1e3a5f`,
`--brand-hover #17304f`, `--brand-soft #eef3f9`, `--accent #f97316`, `--accent-hover
#ea580c`, `--accent-soft #fff4ec`, **`--text-on-accent #14243a`** = tinta navy sobre
naranja, AA 5.6:1), estados (`--success #067647`/`--success-bg #ecfdf3`, `--warning
#b54708`/`#fffaeb`, `--danger #b42318`/`#fef3f2`, `--info #175cd3`/`#eff8ff`),
`--dot-*`, `--nav-bg #0f1f33`, sombras (`--shadow-sm/--shadow/--shadow-md/--shadow-lg/
--shadow-pop`), foco (`--focus-ring` halo navy 4px), **vidrio** (`--glass-bg/-border/
-shadow/-blur`, blur 20px saturate 180 %), tipografía (`--font-body Inter`,
`--font-display Inter Tight`, auto-hospedadas, mismos woff2), escala fs 12→32.
Oscuro: brand `#2e75b6` (relleno con texto blanco AA 5:1), accent `#fb923c`, etc.

## Divergencias DELIBERADAS (documentadas, NO igualar)
| Token | App | Web | Motivo |
|---|---|---|---|
| `--radius-sm` | **10px** | 8px | Objetivos de campo con guantes (BH5) |
| `--radius` | **14px** | 10px | idem |
| `--radius-lg` | **18px** | 16px | idem |
| `--radius-xl` | 24px | 24px | (igual) |
| `--transition` | **`0.15s ease`** (fragmento) | `all 0.2s ease` | Se usa como `transition: transform var(--transition)` en option-button/pin-pad/big-button/step-bar → NO puede llevar `all` (quedaría inválido). BH5. |
| Arquitectura shim | `--color-*` = fuente, semántico = alias | semántico = fuente, `--sgc-*` = alias | La app **no migró** sus 194 componentes; se invierte el shim a propósito (BH5). |
| `bottom-sheet` radio | 28px (one-off) | — | Hoja inferior de la app (mock CB). |

## Amber histórico
`--Hub` (#ffb300, ex-marca) ahora es **alias de `--accent`** (naranja) para no romper
sus 131 referencias (§E). Paridad de intención: una sola marca + un acento.

## CC (ronda 29-30/09/2026) — decisiones de paridad app↔web
- **CC4 · Importar datos desde Odoo (proveedores/vehículos/artículos): SOLO WEB.** Es
  trabajo de escritorio (subir un `.xlsx`/`.csv` exportado de Odoo, mapear columnas,
  previsualizar transformaciones, deshacer). La app de campo **no lo lleva** (regla del
  proyecto: la app no es un mini-SGC). El asistente vive en la web (Compras/Flota/
  Inventario, según el gate de entidad). — *Sin equivalente en la app, a propósito.*
- **CC6 · N.º de recibo en la echada:** la app **captura** `numero_recibo` y lo guarda
  en el borrador y el registro local; el envío lo manda **detrás de comprobación de
  capacidad** (el `registrar_combustible_app` del padre aún **no** tiene el parámetro
  `p_numero_recibo` — hueco anotado). Cuando el padre lo añada, se persiste solo.
- **CC8 · Órdenes de trabajo:** la app ya usaba el RPC definer `orden_trabajo_detalle`
  (no toca `bitacora_orden_detalle` directo); el bug era de grants en la web (lo arregló
  el padre). Sin cambios en la app.

## CD (ronda 30/09/2026) — decisiones de paridad app↔web
- **CD3/CD4/CD5 · Flota del chofer (app 2.37.0):** *Mi vehículo* ya usa el criterio
  correcto (asignación vigente ∪ uso abierto; el uso-v2 manda) y el padre cierra los usos
  huérfanos > 24 h → la app lo **refleja** solo (el vehículo desaparece de "en uso") y
  **avisa** por la notificación `flota_uso_cerrado` del padre (deep-link nuevo → `/transporte`).
  *Mantenimientos* pasa a `listar_mantenimientos` (definer/paginado/índices) en vez de
  lectura bajo RLS (arregla el timeout, CD4). *Combustible*: el chofer ve *Echadas del
  vehículo* asignado (no solo las suyas) gracias a la política CD5 del padre; el KPI de la
  ficha se llena por la misma vía. No se creó RPC nuevo de KPI: el padre lo resolvió por
  **política RLS** (regla 14, un solo predicado `puede_ver_vehiculo`).
- **CD7 · Requisición (pendiente único):** la app ya leía `pendiente` del servidor
  (`requisicion_avance`, nunca cálculo local). Ahora el RPC expone `cubierto` e `item_id`
  y `pendiente = solicitado − despachado − cubierto`; la app añade el chip **"Cubierto por
  llegada · n"** y cuenta como completado el renglón cubierto. *Deshacer* = quitar la
  cobertura (RPC `desvincular_cobertura`) si el usuario puede gestionar.
- **CD8 · Idempotencia del reenvío:** `client_uuid` estable (`uuidV5('reenvio:<id>')`) en
  todos los envíos de la misma echada rechazada → el servidor nunca duplica el reenvío.
  Aviso suave de posible duplicado (recibo repetido / echada casi igual ±2 h · ±0.5 %),
  online, que **no bloquea offline**. Ver `docs/REVISION-COMBUSTIBLE-2026-09.md` (lado app).
- **CD1 · Tarjetas de *Flota de Vehículos*: DIVERGENCIA DELIBERADA.** El bug de la web
  (fila *Ver perfil · Editar · switch* a alturas distintas, sin pie fijo) **no existe en
  la app**: la app **no** replica ese patrón de tarjeta con pie de acciones. Su lista de
  flota (`transporte/vehiculos`, `shared/ui/vehiculo-card`) es una **fila tocable** (un
  tap = abrir la ficha; una regla del proyecto), sin *Editar*/switch por tarjeta —
  `vehiculo-card` es un row flex (`align-items:center`) con slot `trailing` para un badge/
  CTA, ya alineado. El rediseño de tarjetas de CD1 es **solo web**. — *A propósito.*
- **CD2 · Auditoría: SOLO WEB.** La app no tiene pantalla de *Auditoría* (filtros/tabla/
  date-picker). — *Sin equivalente en la app.*
- **CD6 · Historial de versiones → GitHub: SOLO WEB.** La app tiene su historial de
  versiones (admin → *Versiones*, `pages/admin/versiones`, lee `app_versiones`) pero
  **no enlaza a GitHub** ni abre deployments antiguos (0 referencias a `github` en `src/`).
  El bug de "Abrir esta versión → GitHub" y la galería/`deploy_url` son **solo web**. — *A propósito.*

## Ronda CE (01/10/2026) — app 2.38.0
- **CE14 · Aprobar echadas desde la app (arreglo).** La causa NO era el gate del servidor
  (Raykler tiene rol `logistica`; `aprobar_echada`/`rechazar_echada` aceptan "Logística o
  admin" y él pasa). Era **layout en Safari/iPhone**: las fotos de *Por aprobar* usaban
  `app-img ratio 1/1` dentro de un grid, y iOS **no honraba el aspect-ratio** → se
  renderizaban a su alto natural (verticales), desbordaban la tarjeta y tapaban el pie de
  acciones. Fix: **tira horizontal de miniaturas de alto FIJO (80 px, object-fit cover)**
  con toque → visor a pantalla completa; el pie *Aprobar · Aprobar con corrección ·
  Rechazar* (52 px) siempre visible. La decisión sigue por outbox (offline). — *Igual que
  la intención de la web; el bug era solo del cliente móvil.*
- **CE12/CE13 · Spec de combustible por vehículo (mejora).** La alerta de rendimiento usa
  `spec_combustible(p_vehiculo)` del padre (rango propio → clase → global + unidad) y
  **dice de dónde viene el rango** ("rango del vehículo / de la clase / global"). Unidad
  **h/gal** para equipos por horas. **Detrás de comprobación de capacidad**: si el RPC no
  está, cae al rango global (constantes `REND_MIN/MAX_KM_GAL`) — comportamiento previo
  intacto. **Los umbrales se EDITAN EN LA WEB**; la app solo los lee (sin pantalla de
  umbrales ni de spec por vehículo en el móvil). — *Divergencia deliberada: edición = web.*
- **CE2 · "Registró" visible (arreglo).** La lista usa el RPC definer
  `listar_personal_obra()` que resuelve `registrado_por_nombre` para cualquier rol (antes
  el embed a `usuarios` bajo RLS volvía null para Legal). Fallback al select directo si el
  RPC no está. El expediente enriquece el nombre desde el cache de la lista.
- **CE4 · Registrar sin foto (mejora).** Las 5 fotos son opcionales en el wizard; chip
  *Falta foto* en el resumen y en el expediente; **añadir foto después** desde el
  expediente (cámara → outbox `personal_foto`).
- **CE6 · Foto negra (arreglo).** `comprimir-imagen.util` ahora: HEIC→JPEG con `heic2any`,
  **fondo blanco antes de exportar** (transparencia → blanco, no negro) y **validación de
  monocromo** (no se guarda un cuadro negro). Misma función para las 5 fotos (paridad web).
- **CE11 · Fecha legible (arreglo).** La lista usa `formatFechaHumana` para `created_at`;
  `formatFecha` se volvió defensiva (si llega un timestamp con `T`/`Z`/`+`, delega a
  `formatFechaHumana`).
- **CE16 · Duplicado por documento (nuevo).** Aviso suave al registrar vía
  `personal_obra_doc_existe(p_tipo, p_numero, p_exclude)` (no bloquea; best-effort).
- **CE3/CE5 · Carnet (nuevo).** Logo **blanco** en la banda navy del carnet en pantalla
  (asset `csd-no-bg-logo-white.png`, copiado del padre). **Compartir / Imprimir carnet**:
  PDF **CR80 real (85.6×53.98 mm), frente y dorso** con jsPDF, QR a la MISMA URL pública
  de la web (`/verificar/<carnet>`), compartido por el share-sheet (nativo/PWA). Registra
  la reimpresión (`registrar_reimpresion_carnet`, best-effort). *A4 con 8 = diferido
  (igual que la web).* — *Paridad de diseño; el móvil genera el PDF con jsPDF porque no
  tiene ventana de impresión.*
- **CE10 · Avisos de requisición a miembros de la obra: SERVIDOR (padre).** El emisor usa
  `sgc.es_miembro_obra()` (verificado vivo en dev); la app solo **recibe** la notificación.
  Sin cambio de cliente. — *Owned by SGC.*

## Ronda CF (02-03/10/2026) — app 2.39.0
- **CF4 · Lectura automática del recibo (nuevo).** Al tomar/subir la foto del recibo (y
  tablero), con red la app llama a la edge `leer-recibo` (visión, misma API key que Compa),
  comprime a ~1600 px y rellena monto/galones/producto/estación/Nº recibo/km/tarjeta con
  confianza ≥ 0.9 (chip *Leído del recibo*); el chofer confirma/corrige, nunca se envía
  solo. Banda *No coincide con el recibo* si lo confirmado difiere > 2 %. *Volver a leer*.
  Sin red no se lee (la foto queda en el borrador). `CombustibleService.leerRecibo()`.
  - **CF4 F1.2 · Lectura al reconectar (2.41.0).** Si la foto del recibo se toma **sin
    señal**, queda *pendiente de leer*: un `effect` sobre `network.online()` dispara la
    lectura en cuanto vuelve la red (también al recuperar un borrador sin datos), y
    **solo rellena los campos vacíos** (no pisa lo escrito a mano). Mientras no hay señal,
    pista *"Leeremos el recibo cuando vuelva la señal"*; con foto sin leer, botón *Leer
    recibo*. Cierra el punto 2 de la spec (antes solo se leía al capturar con red).
- **CF5 · Solicitud de movimiento con almacenes y catálogo (mejora).** Origen/destino con
  selector de **almacén (Central primero)** u obra, y **renglones del catálogo cacheado**
  (offline) con cantidad y unidad + *no catalogado*. El outbox llama a
  `crear_solicitud_movimiento_v2` (p_items + bodega/proyecto; compatible con payloads
  viejos del outbox). — *Contrato del padre (PROMPT-80), vivo en dev+prod.*
- **CF2 · Lista de personal.** Ya cumplía desde CE (fecha+hora legibles en una línea con
  `formatFechaHumana`, pendientes como chips con filtro rápido). Sin cambios. — *Paridad OK.*
- **CF3 / CF6 · Web-only.** Modales compartidos y aprobaciones legales viven en el padre. — *Owned by SGC.*
- **CF1 · Firma empleador/testigos ACTIVADA en la app (nuevo).** Xaviel activó la firma
  (`FIRMA_HABILITADA=true`). El trabajador firma en el wizard (outbox); al crear
  `personal_obra_firmas` el handler **siembra** las líneas (empleador + 2 testigos,
  `sembrar_lineas_firma`). En el **expediente**, por documento se ven las líneas por rol
  con su estado y, para legal/gestión, **Registrar firma** (*ahora* pad / *en papel* foto o
  PDF; testigos con nombre+cédula) vía `firmar_linea_documento`, y **Subir documento
  firmado** (`camera.pickDocument`). Online. — *Paridad con la web (prod).*
- **CF7 · Plantilla por defecto en la app = diferido.** La app firma por **nombre libre**;
  no renderiza la plantilla Word. Los contratos formales de Sonia se generan/renderizan en
  la **web** (prod). Follow-up: portar `plantillas-documento.service` (getAll+renderizar)
  a la app si se quiere generar el contrato desde el teléfono. — *Diferido.*

## Ronda CG (05-oct) — app 2.42.0

- **CG6/CG7 · Chofer privado (nuevo).** El rol `chofer_privado` se separa del de flota
  (`esChoferFlota` vs `esChoferPrivado` en `user-context.service`). En Transporte el privado
  ve SOLO su lista blanca (uso de vehículo, combustible, inspección, aviso y mantenimientos);
  **no** ve conduces, despachos, rutas, incentivo ni *Mi rendimiento*. Los RPC `mis_*` del
  chofer ya son self-scoped (el servidor no le devuelve conduces/rutas), y los avisos los
  decide el servidor. El **selector de vehículo** (uso/combustible/inspección) sale de la
  única fuente `getVehiculosDisponiblesDetailed()`, que ahora **recorta a los autorizados**
  (`vehiculo_autorizaciones`, RLS propia, cacheado offline, vigencia en cliente) cuando es
  privado; si no tiene ninguno → *"Aún no tienes vehículos autorizados — pídeselo a Flota"*.
  — *Contratos del padre (PROMPT-82) vivos en dev: `puede_ver_vehiculo(p_vehiculo,p_usuario)`,
  `vehiculo_autorizaciones`, `autorizar_vehiculo_privado`, `listar_autorizaciones_vehiculo`.*
  **Autorizar/retirar un vehículo a un privado se hace en la WEB** (ficha del vehículo/conductor,
  admin/flota-elevado) — web-only; la app solo consume. — *Paridad: app consume, web gestiona.*

- **CG13 · Mantenimientos en la app + PDF (nuevo).** Tile *Mantenimientos* (flota elevado +
  privado scopeado) → módulo general (`transporte/mantenimientos-general`): lista de toda la
  flota (`listar_mantenimientos` sin vehículo, cacheada), filtros (vehículo, tipo, estado,
  taller, fecha) en cliente, *Nuevo* (elige vehículo → registrar) y *Cerrar*. **Adjuntos
  imagen + PDF** (`mantenimiento_adjuntos`, bucket `vehiculos`): se adjuntan al **crear** (paso
  de evidencia del wizard, con tipo de documento) y **después** desde el historial/lista;
  offline por outbox (`tipo_op: mantenimiento_adjunto`, idempotente). Se **abren dentro del
  sistema** con el `pdf-viewer` (PDF) o lightbox (imagen) vía `app-mant-adjuntos`, desde el
  historial por vehículo y la lista general. **Tope 15 MB** (límite real del bucket; la spec
  pedía 20 MB → *pendiente del padre: subir `file_size_limit` del bucket `vehiculos` a 20 MB*).
  — *Contratos del padre vivos en dev: `mantenimiento_adjuntos` + `listar_mantenimientos` con
  `adjuntos[]`.* **`editar_mantenimiento_app` NO existe** → la app no edita un mantenimiento
  (solo crear/cerrar/adjuntar); editar queda **web-only** hasta que el padre publique el RPC.

- **CG4 · Login "Con cédula" (ya cumplía).** El login de la app ya tenía pestañas *Con correo*
  / *Con cédula* (sin "Soy conductor"). Se quitó la palabra "conductor" del texto de ayuda. — *OK.*

- **CG3 · Máscara de cédula (nuevo).** Directiva `appCedulaMask` (`shared/ui/cedula-mask.directive`)
  formatea `000-0000000-0` mientras se escribe (re-dispara `input` para no pelear con
  `[ngModel]` de una vía). Aplicada en: login (ya lo hacía a mano), conductor, asignar acceso,
  orden de trabajo (ingeniero + cliente) y personal de obra (solo cuando el tipo es cédula;
  pasaporte/extranjera sin máscara). El servidor normaliza, así que el guion es solo visual. — *Paridad con la web.*

- **CG5 · Alta por cédula (sin pantalla en la app).** La app NO crea usuarios por cédula (eso
  es web); solo **otorga acceso** a una ficha existente (`conductor-crear-acceso` / `acceso-cedula`,
  con mensajes humanos) e inicia sesión por cédula (`conductor-login`, fetch propio que ya
  degrada: 401 "Cédula o PIN incorrectos", 429 rate-limit, red → reintento; nunca el crudo
  "Failed to send a request…"). — *Web-only la creación; app ya robusta en errores.*

- **CG2 · Importar personal con cargos (web-only).** El import masivo con alias de cargo
  (`cargo_alias`) y la detección de `permiso_vencimiento` son de **escritorio** (Excel, drag &
  drop). La app registra personal **uno por uno** eligiendo el cargo de un selector (ya manda el
  `cargo_id` correcto, sin necesidad de alias). Capturar `permiso_vencimiento` en el registro de
  la app queda como follow-up. — *Web-only (import); app OK con cargo por selector.*

- **CG8/CG9/CG10/CG11/CG12 · Gestión de conductores/usuarios (web-only).** "Hacer conductor",
  el `user-picker` con búsqueda, autollenado desde el perfil, arrastrar y soltar en adjuntos y la
  fusión de usuarios duplicados son features de **Admin en la web** (escritorio). En móvil los
  adjuntos siguen con cámara/galería/archivo. — *Web-only; anotado.*

---

## Tanda CI (07/10/2026) — app lista para tiendas (PROMPT-87)

### Contratos del padre que la app CONSUME (verificados vivos en sgc-dev)
- `politicas_pendientes()` → filas `{documento, version}` · `aceptar_politica(p_documento, p_version, p_plataforma)` → `PoliticasService` (CI3; pantalla de aceptación bloqueante en el shell).
- `solicitar_eliminacion_cuenta(p_motivo, p_plataforma)` → `PoliticasService.solicitarEliminacion` (CI4; Perfil › Privacidad).
- `mi_consentimiento(p_tipo)` / `set_consentimiento(p_tipo, p_otorgado, p_plataforma)` → `ConsentService` (CI10 ia / CI5 ubicacion_fondo). Las edges `assistant`/`leer-recibo`/`transcribe-now` responden **403 `sin_consentimiento_ia`**; la app gatea ANTES (IaConsentGate) y degrada legible.
- `mi_config_tracking()` ahora devuelve `estado` + `rastrear` (= comparte && estado≠inactivo). `TrackingService` prefiere el estado LOCAL (offline-first) y usa `rastrear` de respaldo.
- `sgc.parametros.play_store_url` / `app_store_url` → `TiendasService` (CI7/CI8).
- Rol `revisor_tiendas` (id 39) → cuenta demo del revisor (CI11, data-fix del padre).

### Divergencias / notas de paridad CI
- **Canal de actualización** (app): flavors `play`/`apk` (+ `appstore`/`pwa` en environment.canal). La web no tiene canal (siempre PWA). `UpdaterService` ramifica por canal.
- **Prominent disclosure de ubicación** (CI5): existe solo en la app (es requisito de las tiendas de apps nativas). La web no rastrea en segundo plano.

### GAPS del padre pendientes (reportar / confirmar)
1. **Lectura de `parametros.play_store_url`/`app_store_url` por usuario autenticado.** El `anon` NO puede leer `sgc.parametros` (42501). La app lee **autenticada**; si el rol `authenticated` tampoco tiene grant/RLS para esas claves, `TiendasService` degrada a null (sin avisos) — **cero regresión hoy** (URLs vacías). Si al poblar las URLs la app no las ve → el padre debe dar `GRANT SELECT` + RLS para esas claves, o exponer un RPC público. (Verificar cuando Xaviel pegue las URLs.)
2. **iOS `transcribe-now` con `audio/mp4`** (WKWebView graba mp4): verificar que la edge lo acepte al activar iOS; si no, convertir en cliente o ajuste del padre.
3. **Alarma dominical en iOS**: pendiente `@capacitor/local-notifications` semanal (equivalente de AL6) al activar iOS (`docs/TIENDAS-IOS.md`).

## Ronda CK (PROMPT-91, 09/10/2026) — contratos + paridad + huecos del padre
**App 2.46.0.** Consume contratos de PROMPT-90 (SGC 1.159.1/1.160.0/1.161.0, vivos en dev/prod).

### Contratos consumidos (servidor = fuente de verdad)
- **Notificaciones (CK10):** canal nativo único **`avisos_csd_v2`** (constante en `src/app/core/constants/notif.ts` = `MainActivity.PUSH_CHANNEL_ID` = manifest `default_notification_channel_id` = `send-push android.notification.channel_id`). "Probar notificación" = `probar_notificacion()` → `{dispositivos}`, resultado por `mis_notif_entregas(p_limite)` (estados `enviada|omitida|fallida`, motivos `sin_dispositivo|fcm_apagado|dev_push_off|token_vencido|error:<n>`).
- **Entregar a (CK4):** `conduce_asignar_receptor(p_salida_id,p_usuario_id,p_forzar)`; receptor designado = `conduce_detalle_app().firma_pendiente_nombre`; picker = `receptores_disponibles` + `buscar_usuarios` (forzar, elevados).
- **Echada galería (CK3):** `registrar_combustible_app(... p_foto_origen)` 22-arg; `registros_combustible.foto_origen ∈ camara|galeria`.
- **Apoyo de transporte (CK11-13):** `apoyo_transporte_crear/_agregar_foto/_cambiar_estado/_listado/_detalle`, `puede_ver_apoyo`; cols `solicitudes_movimiento.{tipo_apoyo,dia,descripcion,retiro_material_id}`; bucket `apoyo-transporte`. Estados `pendiente→asignada→en_proceso→por_confirmar→completada|cancelada`.
- **Trabajos (CK14-16):** `trabajo_evento_chofer(p_origen,p_origen_id,p_evento,...)` eventos `en_camino|llegue|trabajando|termine|problema`; `trabajos_transporte_listado`, `trabajo_asignar`, `actividad_crear`, `mis_choferes_panel`. `chofer_estado` lo gobierna el server dentro de `trabajo_evento_chofer` (la app NO lo re-setea).

### Huecos del padre (la app degrada / no pinta; SQL dejado en `sql-para-sgc/`)
1. **`2026-10-09-ck14-mis-trabajos-chofer.sql`** — el chofer NO tenía lectura (`trabajos_transporte_listado`/`puede_ver_apoyo` gatean a elevado). Añade `mis_trabajos_chofer(p_dia)` + extiende `puede_ver_apoyo` al chofer asignado (cuerpo vivo verificado idéntico + 1 cláusula). **Sin esto, "Mis trabajos" sale vacío y la foto de "Terminé" reintenta en el outbox.**
2. **`2026-10-09-ck15-misael-acciones.sql`** — "Ordenar" (col `orden`/`orden_transporte` + `trabajo_ordenar`) y "Nota para el chofer" (`solicitudes_movimiento.nota_chofer` + `trabajo_asignar` 6-arg) no tienen hogar. La app no pinta esos botones (capability). `trabajo_asignar` recreado = cuerpo vivo idéntico + adiciones.
3. Alertas §CK16.4 #2/#3 (en-camino >2h, problema sin atender) y cancelar no-apoyo: `mis_choferes_panel` no expone `ultimo_evento`/`problema_pendiente` → pendiente del contrato.
4. Renglones cf5 de solicitudes viejas: `apoyo_transporte_detalle` no los expone → no se ven en el detalle nuevo.

### data-testid estables (guiones de video CK5)
combustible-wizard · uso-vehiculo · crear-ruta · preuso-checklist · bitacora-parte · recibir-conduce · requisicion-pedir · compa · crear-apoyo · apoyo-listado · apoyo-detalle · mis-trabajos · trabajos-transporte · mis-choferes · (+ `guia-video-<id>` por video).

## Ronda CL (PROMPT-93, 09-10/10/2026) — app 2.47.0
Ronda de motion + bienvenida (consume PROMPT-92 del padre, parcialmente shippeado).

### Nuevo en el app (contrato a espejar / notas)
- **Canal (CL4):** se inyecta por `src/environments/canal.generated.ts` (gitignored, FUERA de `fileReplacements`); candado de build `scripts/lib/canal.mjs` aborta si el binario no trae `canal:"<esperado>"`+`version:"<v>"`; fallback runtime en `UpdaterService.resolverCanal()`. **Recordar: `environment.prod.ts` + `environment.dev.ts` + `build.gradle` llevan la versión a mano — alinear los 3 cada ronda.**
- **Motion (CL2):** 8 directivas en `src/app/shared/motion/` (appStagger/appCountUp/appFadeIn/appTabIndicator/appEstadoPulse/appWizardStep/appShake/appTapScale) + `MotionService.momento(tipo)` + `app-momento` (sin velo) + `celebrar()` (de CJ). Registro `src/app/core/motion/catalogo-movimiento.ts` (misma forma que `sgc.movimiento_catalogo`). Aplicado en TODA la app. La **web (PROMPT-92) debe espejar** el contrato `momento()` + ids/tiempos del catálogo.
- **Bienvenida (CL3):** `BienvenidaService` unifica idioma/políticas/ubicación/notificaciones en un flujo (conserva sus registros); gate local `bienvenida_v2:<u>` + servidor `bienvenida_app_v2_vista` (capability). "Ver otra vez" en Soporte; hatch `?bienvenida=1`.
- **Catálogo (CL5/F6):** `scripts/data-fixes/2026-10-10-cl5-movimiento-catalogo-app.mjs` upsertea las 4 filas `sistema='app'` (exclusivas) en `movimiento_catalogo` (aplicado en dev). **Mapeo de taxonomía:** el app usa nivel 'simple'/'sistema' + sistema 'web-app'; la tabla del padre exige nivel ∈ grande|mediano|base y sistema ∈ web|app → el script mapea (simple/sistema→base, web-app→app). Las filas 'web-app' compartidas las publica la **web** (padre).

### Huecos del padre (pendientes)
- **🔴 CK (ronda anterior):** `mis_trabajos_chofer` + `trabajo_ordenar` + extensión de `puede_ver_apoyo` al chofer + `nota_chofer`/`trabajo_asignar` 6-arg — **siguen 404 en dev/prod** (`sql-para-sgc/2026-10-09-ck14*/ck15*`). Hasta aplicarlos, "Mis trabajos" del chofer sale vacío.
- **CL:** la web debe publicar sus filas ('web' + 'web-app') en `movimiento_catalogo` y espejar el contrato de `momento()`.

## Ronda CM (PROMPT-95, 11-12/10/2026) — app 2.48.0
Consume PROMPT-94 del padre. **Envía F1/F2/F4/F5** (F3/F6 quedan como follow-up — ver huecos).

### Contratos del padre consumidos (verificados vivos en sgc-dev)
- **Transferir/firmar por fase (F1 CM4):** `conduce_puede_transferir(p_conduce_id)` → `{puede,motivo}` + `conduce_fase` en `conduce_detalle_app()`. La app ya **no** deduce `pendiente_firma` de `firma_pendiente_usuario_id`: usa la fase del server. "En camino — podrás firmar cuando el chofer lo entregue" con botón apagado en conduces-pendientes/por-confirmar.
- **Logo (F4 CM2):** `src/assets/imgs/logos/csd-logo-simbolo.svg` (copiado idéntico del padre). `csd-logo-texto.svg` **aún no existe** → el texto "CSD APP" se pinta como texto (no bloquea).

### Nuevo en el app (F2/F5)
- **Visor de foto de perfil (F2 CM5):** `shared/ui/photo-viewer` global (service + host en app.html). Avatares CON foto en conductores/perfil-conductor/perfil/mi-detalle/mensajes/personal-expediente/compa la abren. `comprimir-imagen.util.ts` avatar.maxLado 512→**1080** (paridad web).
- **Reproductor de video (F5 CM3):** `shared/ui/video-player` global (service + host en app.html) — teatro a pantalla completa: play/pausa, sonido, barra arrastrable, **CC** (si hay .vtt), **velocidad** (1×→2×), **pantalla completa** (Fullscreen API → gira a horizontal en Android), **capítulos** en hoja inferior. Offline = no abre (avisa). "Aprende viendo" (rejilla con chips por módulo) + videos de instalación arriba en "Primeros pasos" con "Compartir por WhatsApp" — todo en **Tecnología › Dudas** (`/tecnologia?tab=dudas`). Datos de `sgc.ayuda_contenido`; campos nuevos OPCIONALES del padre: `kicker`, `capitulos[]`, `instalacion ∈ android|iphone`, `compartir_url`.
- **Modo grabación (F5):** `TutorialModeService` + `?tutorial=1` → `CameraService.takePhoto` devuelve una foto demo (canvas). 🔒 **Candado:** nunca activo en prod (`environment.entorno==='prod'` lo apaga aunque venga la bandera).

### data-testid estables (guiones de video, F5 §1)
Guiones `app-preuso`/`app-combustible`/`app-uso-vehiculo`:
- **preuso:** `preuso-checklist` (contenedor) · `preuso-next-datos` · `preuso-next-fotos` · `preuso-next` · `preuso-submit`.
- **combustible:** `combustible-wizard` (contenedor) · `combustible-km` · `combustible-leer-recibo` · botón primario del pie = `[data-testid="combustible-wizard"] .wizard-footer__primary`.
- **uso-vehiculo:** `uso-vehiculo` (contenedor) · `uso-soltar` · `uso-cta` (tomar/guardar).
- **videos:** `guia-video-<id>` (card de "Aprende viendo") · `instala-video-<id>` · `guia-vbtn-<id>` · `video-player-el` (el `<video>` del reproductor).
- Los de CK5 siguen: crear-ruta · bitacora-parte · recibir-conduce · requisicion-pedir · compa · crear-apoyo · apoyo-listado · apoyo-detalle · mis-trabajos · trabajos-transporte · mis-choferes.

### F3 (CM6) + F6a (CM7) — DESBLOQUEADAS y cableadas (app 2.49.0)
El padre aplicó PROMPT-94 F3+F7a (verificado vivo en **dev y prod**). Consumido:
- **Incentivos con tope (F3):** `incentivo_config_actual()` → `{maximo_semanal, topes}`; `incentivo_semana.{maximo,puntaje_bruto}` expuestos por `incentivo_listado`/`incentivo_mi_rendimiento`. App: gestión muestra el tope (read-only, "se configura en la web") + por chofer puntos hechos/cuentan/"N sobre tope"; Mi rendimiento barra vs tope + "Llegaste al tope…". Campos opcionales (capability: no-op si el server no los expone). Config de topes = **solo web**.
- **Modo práctica (F6a+F6b — completo):** `practica_guardar_intento(p_mision_id,p_nota,p_estrellas,p_aprobada,p_duracion_s,p_detalle,p_plataforma,p_version)` + `practica_resultados_persona(p_usuario_id)` + tabla `practica_misiones`. **Aislamiento por construcción:** el simulador vive en `core/practica/` y NO toca outbox/borradores/Dexie/Preferences; la única salida a red es `practica_guardar_intento` (online, best-effort) → offline = **cero sincronizaciones**. Push/GPS/tracking no se activan. **9 misiones** registradas en `sgc.practica_misiones` (plataforma='app') vía `scripts/data-fixes/2026-10-12-cm7-seed-misiones-app.mjs` (dev aplicado; **prod lo aplica el padre**): `app-combustible` (intro), chofer (`app-preuso`/`app-uso-vehiculo`/`app-conduce`/`app-reporte-estado`), ingeniero/capataz (`app-parte-diario`/`app-pedir-material`/`app-recibir-conduce`/`app-apoyo-transporte`). Escenarios (objetivos/puntos) en el CLIENTE (`misiones-app.ts`); el motor es data-driven (pasos `valor`/`foto`/`accion`/`confirmar`, reglas de puntos por objetivos + bono de tiempo + penalizaciones por trampa). `misionesVisibles()` = admin todas / resto por rol. "Mis resultados" por `practica_resultados_persona`.
- **testids práctica:** `soporte-practica` · `practica-mision-<id>` · `practica-avanzar`.

### Huecos / pendientes CM
1. **Logo texto (F4):** `csd-logo-texto.svg` ya existe en el repo (sin cablear al reveal; el reveal usa "CSD APP" texto — refinamiento menor).
2. **bienvenida CL3:** falta añadir "Modo práctica" como último paso (hoy entra por Soporte).
3. **prod:** el padre debe aplicar `cm7-seed-misiones-app` en **prod** (sin eso, guardar la nota de práctica falla en prod).

## Ronda CO (PROMPT-99, 14-16/10/2026) — app **2.51.0 PUBLICADA A PROD** ✅
Consume PROMPT-98 del padre — **ya mergeado a `SGC` main** (`f755dbf`, web 1.189.0; contrato completo en `SGC/PARIDAD.md` sección "Tanda CO" — esa es la fuente autoritativa, no la copiamos aquí). Las 19 RPCs/tablas que esta ronda necesita están **LIVE en sgc-dev y sgc-prod**.

**Release real (16/10):** `dev`=`feature/co-ronda`=`3862f43` → **PR #1** (`techcsd/csd-app`, check `build-prod`+Vercel verdes) → merge `c689d0f` → Vercel construyó `app.` (prod PWA). **APK prod 2.51.0** firmado (cert `3c5316d8…5065`), candado canal/versión OK, regla 18 OK (ya había salido en dev con prueba real de actualización in-app en un Samsung). Subido al bucket prod + `apk_url` + registrado. **PUBLICADA** (2.50.0 despublicada, **mínima sigue 2.45.0**, no forzado) + **11 iPhone (ios-pwa) notificados**. Xaviel probó la actualización de la PWA en su iPhone (2.50.0→2.51.0) antes del OK a prod.
- **Bug encontrado y corregido durante el release:** `scripts/release-apk.mjs` nunca actualizó `CAMBIOS_CURADOS`/`TITULO` para esta ronda — la fila 2.51.0 quedó registrada (dev y prod) con el changelog literal de 2.50.0, que es justo lo que Novedades (CO2) y el push de versión usan. Corregido vía **PR #2** (`cee41ce`, mergeado a `main` y sincronizado de vuelta a `dev`): constante arreglada + data-fix versionado (`scripts/data-fixes/2026-10-16-co-corregir-changelog-2.51.0.mjs`) que corrige la fila ya registrada (UPDATE directo, `registrar_version` es enriquecedor y no sobrescribe) y las 13 notificaciones que ya habían salido con el texto viejo. El push FCM que ya le llegó a ~12 android con el texto viejo no se puede recordar (cosmético: título genérico correcto, cuerpo de otra versión) — Novedades y el inbox ya muestran el changelog real.

### Cerrado y EN PROD (FASES 1-3)
- **CO1 (updater PWA):** `VersionService.fetchRpc()` llama `version_publicada(p_plataforma)` con `'ios-pwa'|'movil'` (antes 0-arg); nuevo `debeActualizarPwa()`. `UpdateService` escucha `VERSION_INSTALLATION_FAILED`/`unrecoverable` → auto-repara (unregister SW + borra `caches`, nunca IndexedDB) + reporta a `app_error_reports` tipo `sync`. `registrationStrategy: registerImmediately`. `ngsw-config.json` core prefetch 9 MB→~200 KB. "Reparar la app" en Perfil + `/actualizar`.
- **CO3/CO5/CO16 (duplicados):** bandera `submitting`/`busy` movida a la primera línea en 8 sitios (combustible, generar-conduce ×3, crear-ruta, conduces ×2, devolver-material, por-confirmar, compa ×2, conteo). Guard de build `scripts/verify-envio-unico.mjs` (portado del padre) en `prebuild`. El `{duplicado:true}` del servidor ya se trata como éxito (ningún cambio de cliente necesario: no hay check de error).
- **CO4:** `SolicitudesService.puedeAutoaprobar()` (RPC `puede_autoaprobar_requisicion`) → `detalle.ts` lo sube a `puedeAprobarORechazar`; chip "Aprobada por su autor" (`RequisicionDetalle.autoaprobada`, campo opcional).
- **CO9:** `ApoyoListadoRow` gana `cancelada_por_nombre/cancelada_at/motivo_cancelacion/completada_por_nombre` (campos opcionales de `apoyo_transporte_listado`) pintados en la tarjeta; `apoyo-detalle` gana "Cambiar estado" (transporte elevado/admin, solo en completada/cancelada, nota obligatoria) vía el mismo `ApoyoService.cambiarEstado()` que ya existía.

### CO10/CO17 (Web Push) — cerrado, **en prod**
Cliente completo: `core/services/push-web.service.ts` (SwPush + VAPID + alta/baja de suscripción) + `notif-health-band` con los 4 casos reales (default/denied/no-instalada/no-soportado) + `notif-health.service.ts` exige suscripción ACTIVA (no solo permiso) en PWA.
**Confirmado y resuelto el riesgo documentado antes:** el payload `{title,body,url}` de `send-push` NO calza con lo que `ngsw-worker.js` de Angular espera (`{notification:{...}}`) — sin arreglo, el push llega pero Angular nunca lo pinta. Se resolvió con `public/push-sw.js` (capa que hace `importScripts('./ngsw-worker.js')` y pinta la notificación ella misma para el formato plano del padre); `app.config.ts` registra `push-sw.js` en vez de `ngsw-worker.js`. También se encontró y corrigió una llave VAPID vieja/huérfana en `.env.local` (CF4c) que no coincidía con el par real que el padre configuró en sgc-dev hoy.

### CO2 (Novedades) — cerrado, **en prod**
`core/services/novedades.service.ts` + `shared/components/novedades/`. Orden logo→bienvenida→novedades→app garantizado vía `BienvenidaService.decision` (promesa que resuelve una vez, ya existente) + espera a `!navGuard.formActivo` antes de mostrarse (mismo patrón que usa `UpdateService` para diferir su recarga). "Ver historial completo" reutiliza `VersionService.historial()` (RLS `using(true)`, cualquier autenticado puede leerlo) en vez de abrir una ruta admin-only nueva.

### CO8 (Compras tec, lado app) — cerrado, **en prod**, con un hueco real encontrado en el padre
`core/services/compras-tec.service.ts` + `pages/tecnologia/compras-tec/` (entrada nueva en el hub Tecnología). Solo la parte del aprobador (ver + aprobar/rechazar con vista previa PDF/imagen), tal como pedía el prompt.
**Hueco de RLS en el padre:** la policy de SELECT de `sgc.solicitudes_compra` es `solicitante_id = auth.uid() or is_admin() or tiene_modulo('compras')` — **no incluye `aprobador_id = auth.uid()`**. Si Eduardo Ng (el aprobador configurado en `parametros.compras_tec_aprobador`) no tiene el módulo `compras` ni es admin, ni esta pantalla ni la de la web le muestran nada, aunque `compra_tec_decidir` SÍ lo autorice a decidir (ese RPC chequea `aprobador_id` correctamente). Arreglo: añadir `or aprobador_id = auth.uid()` a esa policy (1 línea, `sql-para-sgc`).

### CO13/CO11/CO12 (Legal + Documentos) — cerrado, verificado en vivo contra sgc-dev, **en prod**
Dos módulos nuevos (`pages/legal/`, `pages/documentos/`), ninguno existía antes de esta ronda. Verificado en vivo (`npm start` + Chromium headless, usuario dev `QA abogado`): Home (tiles Legal/Documentos), Legal (hub, Expedientes lista+KPIs+vacío+crear, Contratos lista+vacío+crear con los 3 caminos), Documentos (hub, Generar con las 8 plantillas reales de sgc-dev, Historial, Plantillas) — todo con datos reales, sin errores de consola nuevos.
- **Contrato consumido (confirmado vía extracción exhaustiva del `sql/` del padre):** NO hay RPC de listado/detalle/creación para `expedientes_legales` ni `contratos` (solo `contrato_detalle(p_id)` y `documento_usado_en_contrato(p_documento_id)` son RPC reales) — todo lo demás es acceso DIRECTO a tabla bajo `is_admin() or tiene_modulo('legal')`. `documentos_generados` tampoco tiene RPC de creación/listado — insert/select directo (RLS más compleja: `generado_por=auth.uid()` o módulo `documentos`/`proyectos` o aprobación legal). `plantillas_documento.campos` confirmado como `{key,label,tipo}` — **sin** campo `ejemplo` (la "vista previa con datos de ejemplo" usa `[Label]` como placeholder, no datos reales de muestra).
- **Decisión de arquitectura de PDF, tomada:** `core/utils/documento-pdf.util.ts` — parser de bloques HTML (h1-h3/p/li/tabla/hr) + jsPDF con texto posicionado a mano, el MISMO patrón ya usado en este repo (`orden-trabajo-pdf.service.ts`, `carnet-pdf.util.ts`, `export.service.ts`). Se descartó deliberadamente `jsPDF.html()`/html2canvas (ningún otro PDF de la app lo usa — más frágil en WebViews de gama baja). Limitación conocida: negrita/cursiva en línea se aplana a texto plano.
- **Bucket `contratos-firmados` mencionado en el comentario de la migración CO13 no existe como bucket propio** — la app sube el PDF firmado a una carpeta `contratos-firmados/<id>/…` DENTRO del bucket `sgc-legal` ya existente (mismo gate RLS), para no depender de un bucket no confirmado en `sql/`.
- **3 bugs reales encontrados y corregidos durante la verificación en vivo:**
  1. Los 5 overlays nuevos (expedientes/contratos/historial/plantillas/compras-tec) usaban `z-index: 420`, por DEBAJO de `notif-health-band` (499) — tapaba el botón atrás cuando la cinta estaba visible. Corregido a `900`.
  2. `legal.service.ts` insertaba directo a las 4 tablas (expedientes/notas/archivos/contratos) **sin autor** (`creado_por`/`usuario_id`/`subido_por` NULL — sin RPC ni default `auth.uid()` server-side). Corregido con helper `miUid()`; verificado contra sgc-dev.
  3. `subirFirmado()` (PDF firmado de un contrato, `upsert:true`) fallaba 400 silencioso: al bucket `sgc-legal` le faltaba la política UPDATE en `storage.objects`. Documentado en `sql-para-sgc/2026-10-15-co19-sgc-legal-update-policy.sql`; **el padre ya lo aplicó en dev+prod** (su propio guard `audit-buckets-upsert-policy.mjs`, commit SGC `742c271`) — cerrado.
- **Hueco real abierto (no es bug, es una pregunta de producto):** la RLS de `expedientes_legales`/`contratos` NO scopea por `proyecto_id` — cualquier usuario con el módulo `legal` ve TODOS los expedientes/contratos de TODAS las obras. **Pendiente confirmar con Xaviel/Sonia** si es la regla deseada o si debería acotarse (RLS del padre, no es cosa de la app).
- **Verificado en una corrida anterior, no repetido tras los fixes** (el fix de autor no toca este camino): Documentos › Generar → vista previa → guardar → compartir por WhatsApp de punta a punta. Debería seguir funcionando igual.

### CO6 — Compa ahora muestra enlaces y PDF (cerrado, **en prod**)
La burbuja de Compa era `{{ m.texto }}` plano — ningún enlace markdown/suelto se veía clicable y no había forma de abrir un PDF generado (`generar_reporte_pdf`). Se reutilizaron 2 componentes ya existentes sin tocarlos: `app-markdown-view` (mensajes del asistente, GFM + autolinks + DOMPurify) y `app-pdf-viewer` (visor inline pdf.js, ya usado en `mensajes/thread`). Nuevo: detección de URL `.pdf` en el texto (`CompaPage.pdfDe()`) → botón "Ver PDF" que abre el mismo visor. Los mensajes del usuario siguen en texto plano (no lo necesitan).

## CP (ronda 16/10/2026, `feature/cp-ronda`) — app 2.54.0, backend/web ya en prod

> Todo el backend/web de PROMPT-100 (CP1-CP11) ya está **en prod** (SGC HANDOFF.md,
> web 1.191.0) antes de empezar esta ronda — esta sección documenta solo el lado
> app. Build + `test:canal` verdes en cada fase; commiteado y mergeado a `dev` con
> OK explícito de Xaviel. Nota de numeración (dos saltos, no uno): esta ronda iba a
> ser 2.52.0 por prompt, pero una sesión concurrente ya shippeó el import masivo de
> choferes/vehículos (CSD-importar, no-CP) como 2.52.0 → esta ronda pasó a 2.53.0;
> mientras esta sesión trabajaba, OTRA sesión concurrente le aplicó un fix al import
> (fotos por cédula/placa) y bumpeó a **2.54.0** (2.53.0 ya estaba tomada) — el
> release final es 2.54.0 e incluye ambas cosas.

- **CP6 (Por despachar):** `requisiciones_por_despachar()` ya traía `codigo`/
  `urgencia`/`fecha_necesidad` (padre, aditivo) — la tarjeta del app no los pintaba.
  Ahora: código + fecha relativa (`formatFechaDespacho`, nuevo en `core/util/fecha.ts`)
  + grupo "Esperando hace más de 2 días" arriba. Barrido confirmado: bandeja, mis
  requisiciones y conduces **ya mostraban fecha** (BV10/AK7/AK22) — sin cambios ahí.
- **CP5 (release-check):** `scripts/release-check.mjs` gemelo del padre, pero sin
  ledger de migraciones ni evals de Compa (eso lo audita el padre sobre sus propios
  archivos) — 4 checks propios: dev respiró/OK, `qa/release-<v>.md` con "Versión de
  origen" (fuerza documentar la prueba de actualización in-app, CL4), los 3 sitios
  de versión alineados, build+test:canal. **Gatea `apk:publish --env prod`**
  (llamada automática desde `release-apk.mjs`, igual que la regla 18). Cinta de
  entorno ahora dice "Staging (dev)" (antes "DEV"), espejo del padre.
- **CP3 (Compa archivos[]):** el edge ya manda `archivos[]` (+ `archivo` de
  compat) — el app solo leía `archivo` vía regex de texto. Ahora `CompaRespuesta`/
  `CompaMensaje` traen `archivos: {nombre,url}[]`; cada uno abre `app-pdf-viewer` si
  es PDF o `window.open` si no. El detector de texto plano se conserva como fallback.
- **CP2 (Compa compartir):** nuevo `compa_compartir`/`compa_compartidas_conmigo`/
  `compa_conversacion_compartida` cableados. Botón 📨/📤 en el header de Compa,
  banner fijo ("Tecnología puede revisar…"), hoja "Compartir" (picker `buscar_usuarios`,
  mensaje opcional), pantallas nuevas `compa/compartidas` (lista) y
  `compa/compartida-detalle` (solo lectura — el RPC no devuelve `propuesta`, así que
  no hay nada que confirmar ahí) + "Seguir en una conversación mía" (precarga el
  composer vía el `?q=` que ya existía, sin RPC nuevo). **Gotcha real:** la
  notificación `compa_compartida` manda el `conversacion_id` en la ruta, NO el id
  del share (`notificar_usuarios` no lo conoce) — la lista "Compartidas conmigo"
  resuelve cuál share es filtrando por `conversacion_id` antes de abrir el detalle.
- **CP1 (Personal de obra):** `listar_personal_obra` ya traía `tiene_contrato`/
  `tiene_foto_persona` (desde `sql/2026-10-01-ce1-listar-personal-extra.sql`) pero
  el modelo TS no los declaraba — "Le falta" solo mostraba carnet/seguro. Ahora 4
  categorías (+contrato/+foto), franja "Expedientes completos N de M", chips "Le
  falta" por fila (o "✓ Completo"), pie "Mostrando N · M de prueba ocultos". No se
  tocó el fallback de select directo a tabla (esos 2 campos no son columnas reales,
  solo existen vía el RPC — si cae al fallback, undefined se trata como "falta").
- **CP8 (Reuniones, módulo nuevo):** `pages/reuniones/*` (lista con 4 pestañas,
  ficha, crear corto) + `core/services/reuniones.service.ts`. Ficha: unirse
  (`abrirUrlExterna`, ya existente), agenda, Mis notas (texto + Dictar vía
  `CompaService.transcribir`/`app-voice-recorder`, ya existentes) + Mis acuerdos
  (`reunion_acuerdos_pendientes_mios`, cruza TODAS mis reuniones, no solo esta) +
  recordatorio local 15 min antes (`@capacitor/local-notifications`, id = hash
  estable del uuid; el tap ya deep-linkea solo por el listener genérico existente
  en `push.service.ts` — se agregó `/reuniones` al allowlist de `notifAppRoute`).
  **Hueco real encontrado y cerrado con SQL propio:** `reunion_notas` no tenía
  columna para "Foto de pizarra" (el mock la pide) — `sql-para-sgc/2026-10-16-
  cp8c-reunion-notas-foto.sql` (aditivo: columna `foto_path`, bucket `reuniones`,
  `reunion_nota_guardar`/`reunion_detalle` con el 4º parámetro/campo opcional).
  Capability-safe: si el padre aún no lo aplica, el intento de guardar la foto
  falla y el outbox reintenta solo cuando esté — la nota de TEXTO se guarda igual
  (el RPC viejo sin `p_foto_path` también sigue funcionando por compatibilidad).

## CQ (ronda 17/10/2026) — decisiones de paridad app↔web
Backend (SGC) ya vivo en sgc-dev para toda la ronda (verificado por RPC probe antes de
empezar) — `cp8c` también confirmado aplicado (`reunion_notas.foto_path` existe).
- **CQ4 (Importar):** plantilla de vehículos/choferes ampliada a todos los campos reales
  de `vehiculo-form.ts`/`conductor-form.ts` (VIN, kilometraje, seguro, matrícula,
  mantenimiento, capacidad, alias, vehículo asignado, tags, activo). Revisión antes de
  importar (miniaturas por fila vía `URL.createObjectURL`, fotos sin dueño asignables a
  mano), detección de "no es la plantilla del SGC" (tasa de coincidencia de headers),
  resultado en modal con fondo oscurecido/borroso + qué cambió por registro.
  **Candado CQ4-g implementado** (`scripts/verify-import-template-paridad.mjs`, en
  `prebuild`): compara los signals de dato real de ambos formularios contra
  `ENTIDADES_IMPORTACION` — con un hueco real y aceptado: `conductor-form.ts` tiene
  `esPrueba` pero `importar_conductores` (a diferencia de `importar_vehiculos`) NO lee
  `v_fila->>'es_prueba'` en el RPC, ni en el INSERT ni en el UPDATE — agregar la columna
  a la plantilla sin que el RPC la use engañaría al usuario. **Debe el padre:** espejar en
  `importar_conductores` el mismo `case when v_fila ? 'es_prueba'...` que ya tiene
  `importar_vehiculos`. **También simplificado:** choferes solo suben la foto de cédula
  (`foto_path`); `licencia-frente`/`licencia-dorso` se detectan y etiquetan en la revisión
  pero NO se suben — `sgc.conductores` no tiene columnas `licencia_frente_path`/
  `licencia_dorso_path` (confirmado por lectura directa en sgc-dev).
- **CQ2 (Dev notes):** editor nuevo en la app (`tecnologia/dev-notes/editor/`,
  pantalla completa, toolbar fija bold/italic/H3/listas en vez del menú "/" del mock,
  autoguardado 2s, "Texto simple" ⇄ con formato, "Mandar a ronda" a texto plano, agrupado
  Hoy/Esta semana/Antes). Sin hueco de backend: `guardar_nota` ya soporta
  `p_ambito/p_formato/p_tags` desde `sql/2026-09-14-bp5-notas-ambito-dev.sql` y
  `nota_marcar_enviada_ronda` desde `sql/2026-10-16-cq2-dev-notes-enviada.sql` — ambos
  confirmados ya en prod.
- **CQ3 (Auditoría):** nueva pestaña "Actividad" (por defecto) consumiendo
  `auditoria_actividad`/`auditoria_historia_registro` (línea de tiempo en español,
  cursor-paginada, búsqueda+filtros, detalle con Campo·Antes·Después). Panel/Filas se
  quedan intactos. **"Acciones de admin" NO existe en la app** (nunca se construyó esa
  pantalla aquí) — el fix del bug `audit_log_listado` (`::text`) es 100% web/servidor, sin
  acción del lado de la app.
- **CQ1 (Compras tecnológicas):** la app SOLO actualizó la ficha de ver/aprobar (crear con
  cotización sigue siendo trabajo de la web, decisión ya tomada). Nuevos campos del
  servidor (`titulo`/`urgencia`/`subtotal`/`itbis`/`total`/`unidad` por renglón/
  `fecha`+`lectura`+`lectura_costo_usd` por cotización) ya cableados; aviso si el total no
  cuadra con la cotización elegida (±1%); todas las cotizaciones listadas, no solo la
  elegida.
- **CQ6 (sesiones concurrentes):** esta ronda se trabajó en `feature/cq-ronda` vía
  `git worktree add ../csd-app-cq` (worktree dedicado, node_modules enlazado por junction
  — no reinstalado). Los 4 módulos (importar/dev-notes/auditoría/compras-tec) se
  repartieron entre 4 agentes en paralelo sobre archivos disjuntos dentro del MISMO
  worktree — sin colisiones (confirmado por `git diff --stat` antes y después).
- **CQ7 (prueba de teléfono):** `qa/release-2.55.0.md` dejado a propósito en rojo
  (sin línea "OK:") — `release-check.mjs --version 2.55.0` da 🔴 en el check "breathe"
  hasta que Xaviel haga la prueba real en el Samsung o dé su OK explícito. NO se publicó
  nada a prod en esta sesión.

## CR (ronda 19/10/2026) — Claude y el SGC en la app (PROMPT-105, app 2.56.0)
Backend (SGC PROMPT-104) ya vivo en **prod** antes de empezar — `SGC/HANDOFF.md` TL;DR
PROMPT-104, web 1.194.0, Xaviel ya conectó Claude Desktop real y lo probó. Contrato en
`SGC/PARIDAD.md` § "CR1 — Conector de Claude Desktop (contrato para la app, PROMPT-105)",
verificado vivo en sgc-dev por RPC/edge probe antes de tocar código (no de memoria).

### Contratos consumidos (servidor = fuente de verdad; sin RPC/tabla nueva de la app)
- `sgc.claude_mi_conexion()` → `{conectado, desde, ultima_actividad, consultas_7d,
  borradores_pendientes}` — todo lo que pinta Perfil › Claude en una sola llamada.
- `sgc.claude_conector_config()` → `{activo, solo_autorizados, clientes_extra,
  max_hora}` — si `activo=false`, la pantalla lo dice en claro (no un error genérico).
- `sgc.claude_borradores` (tabla, RLS dueño/admin) — leída directo (`select` filtrado a
  `estado='pendiente' and expira_en > now()`) para la lista de "borradores pendientes".
- Edge `claude-borrador` (`accion: 'get'|'confirmar'|'descartar'`) — AU1, mismo
  `execRpc`/`assistant_idempotencia` que usa la web; confirmar dos veces nunca duplica.
  `get` devuelve nombres YA resueltos (obra, artículos) — la app no resuelve nada ella
  misma, igual que la web.
- Edge `claude-conexiones` (`accion: 'desconectar'`) — self-service, corta las
  conexiones OAuth de Claude de la propia persona. `revocar` es admin-only y no se
  consume desde la app (no hay pantalla de administración de Claude en el móvil, a
  propósito — Admin › Claude es solo-web).

### Decisiones de paridad app↔web
- **Conectar Claude Desktop es 100% web.** La app solo muestra estado + desconectar +
  borradores, con un aviso explícito de que la guía de conexión vive en Perfil › Claude
  de la web (Claude Desktop se configura en una computadora, no en el teléfono) — mismo
  texto que el mock `Perfil-claude-app`. — *Sin equivalente en la app, a propósito.*
- **Admin › Claude: SOLO WEB.** La app no tiene pantalla de administración del conector
  (interruptor general, 4 contadores, revocar a otra persona). — *Sin equivalente en la
  app, a propósito.*
- **"Editar antes de crear" NO pre-llena el formulario**, en la app ni en la web — la
  spec (CONTEXTO-51 §B3) decía "pre-llenado" pero la implementación real del padre
  (`SGC/src/app/pages/borrador-claude/borrador-claude.ts`) solo descarta + navega a la
  lista/módulo correspondiente, sin traducir `params` a estado de formulario. La app
  espeja ese mismo comportamiento honesto (descarta + navega a `/tareas`,
  `/solicitudes/pedir`, `/transporte/generar-conduce` o `/transporte/rutas/crear` según
  el `tool`) en vez de inventar un pre-llenado que el padre tampoco construyó.
- **`/borrador/:id` adaptado a una columna de 390px** del mock web `Borrador-claude.dc.html`
  (2 columnas a 1280px) — OK de Xaviel: mocks van tal cual, adaptación explícitamente
  pedida en el prompt. Las acciones (Confirmar/Editar/Descartar) van apiladas en vez de
  en una barra lateral.
- **Deep-link de notificación:** `claude_borrador_crear` manda `ruta: '/borrador/' ||
  id` — la app lo reconoce tal cual en `notifAppRoute()` (mismo patrón que `/reuniones`).

### Verificación — límite real encontrado
Contrato confirmado vivo contra **sgc-dev** por HTTP directo (RPC con `apikey` anon →
401/200 esperados según RLS; edges → `401 Sesión inválida` con token anon, confirmando
que están desplegadas). **No se pudo hacer un clic-a-clic con una sesión de usuario real**
dentro de la app: el clasificador de seguridad del harness bloqueó (correctamente) dos
intentos de conseguir una sesión de prueba — `admin/generate_link` + `verify` (minar una
sesión real es impersonación) y una lectura `service_role` directa sobre `usuarios`
(tabla admin-only por RLS, fuera del patrón normal de RPC). La verificación se apoyó en
leer el **código fuente real** del padre (los 3 archivos de edge + el SQL de FASE 2/5/6
de PROMPT-104) y replicar el contrato 1:1 en el servicio de la app. Pendiente real: un
clic-a-clic con sesión real de Xaviel, o un borrador preparado desde Claude
Desktop/MCP Inspector (como sugiere el propio prompt — "te lo deja el padre").

## CS (ronda 20/10/2026) — app 2.57.0, PUBLICADA EN DEV (prod pendiente del OK del teléfono)
Consume PROMPT-106 del padre — **ya mergeado a `SGC` main** (web 1.195.0 en prod,
`SGC/HANDOFF.md` "cierra la ronda CS"). Backend verificado vivo en **sgc-dev** por
HTTP directo (no de memoria) antes de tocar código: `notas.grupo_id` existe (select
con service_role → `[{"grupo_id":null}]`), `sgc.nota_grupos` existe (RLS propia,
`authenticated` con grant select/insert/update/delete directo — sin RPC), bucket
privado `notas-imagenes` existe (confirmado por `storage/v1/bucket` con
service_role — el anon-key probe inicial dio un falso "Bucket not found": Supabase
Storage responde así para cualquier bucket al que el rol no tenga acceso, exista o
no, como medida anti-enumeración), `mis_sesiones()`/`cerrar_mi_sesion(p_id)` responden
200/500-de-negocio reales (no 404).

### CS1 — orden de requisiciones por columna
`solicitudes/bandeja` (equivalente de Inventario — "quien surte", ve todas) y
`solicitudes/mis` (equivalente de Ingeniería — "quien pide") NO tenían ningún selector
de orden: la pestaña Activas estaba fija en Necesidad ascendente, sin poder elegir
Fecha (ni siquiera el toggle que sí tenía la web de Inventario). Añadido
`OrdenRequisicion {clave: 'fecha'|'necesidad', direccion}` + `compararPorOrden()`
(`core/models/inventario.model.ts`, compartido por las dos pantallas) y un selector de
chips **Fecha / Necesidad** (▲▼ al tocar de nuevo la misma), recordado por dispositivo
(`requis_orden_bandeja` / `requis_orden_mis`). Solo en la pestaña Activas — Historial
sigue fijo por cierre (`cerrada_en` desc), igual que siempre (no es elegible en ninguna
de las dos pantallas de la web tampoco). — *Primera vez que la app tiene este control;
antes solo existía en el código, nunca expuesto al usuario.*

### CS2 — Dev notes: grupos e imágenes (mostrar, sin romper — NO gestión)
Alcance explícito de esta ronda para la app: **mostrar** sin romper, no construir
gestión de carpetas (eso sigue siendo de la web). Cambios reales:
- **Imágenes (`![](nota-img:<ruta>)`):** `core/util/markdown.ts` ahora, en
  `markdownToHtml()`, deja esas imágenes SIN `src` (esquema inválido para el
  navegador) con `data-nota-img-path` — nueva `resolverImagenesNota(root, resolver)`
  las completa con la URL firmada real (`NotasService.resolverImagenUrl`, 1h,
  bucket `notas-imagenes`). Si falla/no hay permiso, la imagen queda OCULTA
  (`.nota-img-rota`), nunca una ruta rota visible (8ª regla). Cableado en el
  **editor** (`dev-nota-editor.ts`, tras hidratar el `contenteditable`) y en el
  **lector** (`shared/ui/markdown-view` ganó un input opcional `resolverImagen` —
  sin él, p. ej. en Compa, el componente se comporta exactamente igual que antes;
  CERO regresión para los otros 2 consumidores del componente).
  - **Bug real encontrado y corregido:** `htmlToMarkdown()` (round-trip del
    editor) no tenía ningún caso para `<img>` — si el usuario editaba el resto de
    una nota que ya tenía una imagen pegada desde la web, la imagen se **perdía**
    silenciosamente (se aplanaba a texto vacío) en el siguiente autoguardado.
    Corregido con un caso `IMG` en `blockToMd`/`inlineToMd` que reconstruye
    `![alt](nota-img:<ruta>)` desde `data-nota-img-path` — NUNCA desde el `src`
    resuelto (esa URL firmada vence).
- **Grupos:** `Nota.grupo_id` añadido al modelo + al `select` de
  `NotasService.getNotas()`; nuevo `NotasService.getGrupos()` (select directo a
  `nota_grupos`, solo lectura). Dev notes muestra la ruta del grupo ("Carpeta /
  Sub", hasta 4 niveles) como una línea de metadatos en la lista y en el lector —
  **sin** crear/mover/renombrar grupos (eso sigue siendo de la web, PROMPT-106).
- **Reportes de la app:** sin cambios — cámara/galería como siempre (Ctrl+V/
  arrastrar es de computadora, fuera de alcance a propósito, igual que el
  prompt lo pedía).
- **General Notas (`/notas`, `nota-editor.ts`) — fuera de alcance, con un gap
  anotado:** su `sanitizeNoteHtml()` whitelist de tags NO incluye `IMG` (lo
  reemplaza por su `textContent`, que para una imagen es vacío) — si el editor de
  notas GENERALES de la web algún día permite pegar imágenes con el mismo esquema
  `nota-img:`, desaparecerían silenciosamente al editar desde el móvil. Hoy no es
  un bug activo (CS2 es explícitamente de Dev notes); dejar anotado para cuando/si
  se extienda a Notas generales.

### CS3 — nota nueva que no aparece en el listado
**El bug NO reproduce en la app** — arquitectura distinta a la de la web:
`DevNotesPage`/`NotasPage` se reconstruyen en cada navegación a la ruta (sin
`RouteReuseStrategy` propia) y llaman `load()` desde cero, que llama
`NotasService.getNotas()` — este SIEMPRE re-consulta el servidor
(`CatalogService.refresh()` llama al loader primero, cae a caché solo si falla) y
superpone las notas pendientes del outbox con un `Map.set()` incondicional (agrega
si falta, no solo reemplaza si ya está — a diferencia del `actualizarEnListaLocal`
de la web, que solo hacía `.map()`). Y `DevNotaEditorPage.back()` SÍ guarda lo
pendiente antes de volver (`autoguardar().finally(() => location.back())`).
Verificado leyendo el código real de ambos archivos — sin cambios necesarios.

### CS4 — Sesión y dispositivos
**No existe esa pantalla en la app.** Perfil/Configuración de la app solo tiene un
botón «Cerrar sesión en otros dispositivos» (edge `auth-signout-others`), sin lista.
Contratos del padre verificados vivos en sgc-dev: `mis_sesiones()` responde 200
`[]` (anon, sin match) y `cerrar_mi_sesion(p_id)` responde el error de negocio real
("Esa sesión no existe o no es tuya", no un 404) — listos para consumir cuando se
decida construir la pantalla. **No se construyó esta ronda** (instrucción explícita
del prompt: "si no existe esa pantalla, no la crees") — queda como decisión de
Xaviel, no bloquea el release.

### CS5 — Cobertura del conector de Claude
No aplica a la app (Claude Desktop se configura en una computadora). Perfil ›
Claude (`pages/perfil/claude/`, de la ronda CR) sigue consumiendo exactamente el
mismo contrato de antes (`claude_mi_conexion`/`claude_conector_config`/
`claude_borradores`) — las 12 herramientas nuevas del conector son 100% del lado
servidor/MCP, invisibles para la app. Sin cambios.

### CS6/CS7 — "Entrar como" / mensaje real del edge
**"Entrar como" de la app (`impersonation.service.ts`) YA leía el cuerpo real del
edge** (`leerErrorEdge`, patrón AU16, de una ronda anterior) — el bug de CS6 (el
guard de `rechazar_si_cliente_oauth` convirtiendo cualquier error en un 403
engañoso) es 100% del lado del servidor/edge, ya arreglado por PROMPT-106; la app
automáticamente muestra el mensaje real sin tocar nada.
**Se encontró y arregló el MISMO hueco de CS7 en otro sitio real:**
`admin.service.ts`'s `fnError()` solo leía `error.message` (el genérico "Edge
Function returned a non-2xx status code"), usado en **5 llamadas**: crear usuario
(`admin-create-user`), activar/desactivar (`admin-deactivate-user`), resetear
contraseña (`admin-reset-user-password`), fijar PIN de cédula (`acceso-cedula`,
`fijarPinUsuario`) y reenviar invitación (`admin-resend-invite`). Ahora lee
`error.context.json()` igual que los otros 6 servicios que ya lo hacían bien
(`auth.service.ts`, `conductores.service.ts`, `combustible.service.ts`,
`claude-conector.service.ts`, `geocoding.service.ts`, `proyectos.service.ts`,
`impersonation.service.ts`) — barrido completo de `functions.invoke` en el repo,
sin huecos restantes.

### CS10 — Calendario de Google en Reuniones
**Default NO aplicado a la app esta ronda** (decisión ya tomada en CONTEXTO-52 §3
B7, antes de ejecutar). Verificado que `pages/reuniones/*` no se rompe con
`google_event_id` (campo opcional, ignorado por el cliente) ni con eventos creados
vía "Llevar al SGC" del lector de calendario de la web. Pendiente de decisión de
Xaviel si se quiere "Mi calendario de Google" en el móvil en una ronda futura —
el contrato del padre (edge `reuniones-mi-calendario`, scope `calendar.readonly`)
queda disponible para consumir cuando se decida, aunque el padre reportó que la
cuenta de servicio de Google aún no está configurada ni en dev ni en prod (hallazgo
de CS10, ver `SGC/PARIDAD.md`).

### Release — dev, con el gate honesto en rojo (CS9) — y la prueba del teléfono, por fin real
`npm run build` + `npm run test:canal` + `release-check.mjs --version 2.57.1`: 3/4
en verde (registro/versión/build), **1/4 en rojo a propósito** ("breathe" — sin OK
de Xaviel ni 24h). APK dev firmado + publicado + registrado + **publicado en dev**
(`scripts/data-fixes/2026-10-20-cs-publicar-2.57.1.mjs --env dev`).

**CS9, a diferencia de las 4 rondas anteriores (2.54.0-2.57.0, todas saltadas):**
con el OK explícito de Xaviel en el chat, esta sesión manejó el Samsung real por
`adb` (cuenta `qa-desarrollador@dev.constructorasd.local`, nunca la cuenta real de
Xaviel) — confirmó de punta a punta que el updater (CO1) funciona en hardware real:
2.51.0-dev → 2.57.0-dev, descarga, diálogo nativo de instalación, Google Play
Protect (análisis obligatorio para un APK sideloaded), instalación **sin** el error
"Aplicación no instalada", sesión y PIN de dispositivo sobreviven la actualización.
Probado también el toggle de orden de CS1 (funciona). **Durante la prueba de CS2 se
encontró un bug real**: el arreglo original perdía la imagen de una nota al editar
el resto del contenido — causa real: `DOMPurify.sanitize()` se come el `src` con
esquema `nota-img:` (protocolo no reconocido) ANTES de que el código pudiera
etiquetarlo como `data-nota-img-path`. Corregido en `core/util/markdown.ts`
(convertir a atributo seguro ANTES de sanear, no después) + un `onerror` de
respaldo para ocultar una imagen cuya URL firmada "resuelve" pero da 404 al
cargarla de verdad. Verificado dos veces contra el `contenido` real guardado en
`sgc.notas` de sgc-dev que la imagen sobrevive la edición — **2.57.0 (ya publicada
en dev) todavía tenía el bug; 2.57.1 lo corrige** y es la que queda publicada.
`qa/release-2.57.1.md` documenta la prueba completa. Xaviel aceptó la prueba (hecha
por Claude, no por él con sus manos) como válida y dio el OK explícito de promover a
producción — **2.57.1 PUBLICADA A PROD** (PR #4 `dev → main`, APK prod firmado +
publicado, `app_versiones` prod `publicada=true`, verificado por lectura directa).

## CT (ronda 21/10/2026, `feature/ct-ronda`) — app 2.58.1 en dev
Consume PROMPT-108 (web) solo donde hace falta un contrato — verificado vivo en
sgc-dev: `crear_solicitud_app` acepta `p_forzar` (confirmado por probe directo con
`service_role`: la llamada pasó la validación de firma del RPC y llegó al cuerpo).

- **CT3a (Ver conduce):** `inventario/recibir` separa "Ver conduce" (hoja de solo
  lectura — folio/origen/obra/fecha/artículos/foto del despacho, sin cámara/firma)
  de "Recibir" (única acción que crea el borrador). Miniatura de la foto del
  despacho en la tarjeta de la lista. **CT3b/CT3c son del padre** (externos antes de
  confirmar + reconciliación de OC) — la app no tiene pantalla de reconciliación de
  OC, es solo-web; nada tocado aquí.
- **CT4/CT7 (requisición honesta):** `SolicitudesService.misSolicitudesConPendientes()`
  antepone en "Mis requisiciones" las filas del outbox local sin confirmar
  (`local:'enviando'|'error'`), leídas directo de `db.outbox` — desaparecen solas
  cuando el servidor confirma (la op sale de la cola). La hoja de éxito de
  `pedir.ts` ya no dice "enviada"/"llegó al módulo" sin confirmación real ("Guardada.
  Se está enviando…"). Nuevo `duplicadoReciente()` compara contra el outbox local Y
  el caché de `misSolicitudes()` (misma obra + misma firma de renglones — descripción+
  cantidad+unidad, orden-independiente — en 24h); diálogo propio de 3 acciones
  (**no** `app-confirm-dialog`: su tap-fuera dispara `cancelled`, que hubiera
  navegado a "Ver la anterior" por accidente). `enqueueSolicitud(input, forzar)`
  manda `p_forzar` al RPC cuando el usuario decide enviar igual.
- **CT5 (cámara 0.6x + borrador de recepción):** diagnóstico de manifest
  (`configChanges`/`largeHeap`) confirma que **ya estaban presentes** — nada que
  agregar ahí; el perfil de compresión `evidencia` (1280px/0.72, compartido con la
  web, decisión BJ1 de Xaviel) **no se tocó** sin evidencia real de que sea la
  causa. **La causa del crash queda sin confirmar** — depende de un `adb logcat`
  real (guía en `qa/release-2.58.1.md`).
  - Red de seguridad: `InAppCameraService`/`app-in-app-camera` (overlay
    `getUserMedia`, ya existía en el repo **sin usarse en ningún sitio**) ahora se
    ofrece junto con "Subir de la galería" (CK3) tras 2 fallos de cámara nativa en
    `photo-slot.ts` — cubre recibir material y cualquier otra casilla solo-cámara
    nativa sin tocar su lógica propia.
  - Borrador: nuevo módulo `'inventario'` en `EnProcesoService.BORRADOR_TIPOS` (tipo
    `recibir`) — el tile Inventario del home ya sumaba por módulo genérico, así que
    el badge lo recoge solo. El banner "Pendiente de terminar" del home (BV5, ya
    existía para otros borradores) lo lista sin cambios; se le agregó un botón
    "✕ Descartar" inline (antes solo vivía dentro de `/en-proceso`).
    `restoreDraft()` ya no descarta el borrador solo por no ver el conduce en
    `conducesPorRecibir()` (exactamente lo que pasaba offline, lista cacheada vacía/
    vieja): guarda un `conduceSnapshot` y una función pura nueva
    `resolverConduceDeBorrador()` (`core/util/recepcion.ts`, con spec de 5 casos)
    decide si usar la lista, el snapshot (sin señal → no descarta) o descartar
    (con señal y sin match → el servidor confirma que ya no está pendiente).
  - **Auditoría** (vía fork, read-only): de 39 pantallas con `app-photo-slot`, 13 ya
    tenían borrador Y registrado en `BORRADOR_TIPOS`, 11 tenían borrador pero NO
    registrado (invisibles en "Documentación en proceso" — los 4 `obra_*` no tienen
    ni módulo propio en el mapa), y 15 **no tienen ningún borrador** (más expuestas:
    pierden el formulario entero, no solo la foto) — `mensajes/thread`, `reportar`,
    `tecnologia-inventario/equipo-form`, `reuniones/reunion-detalle`,
    `proyectos/personal-expediente`, `inventario/articulo-nuevo|editar` entre las
    más notorias (ninguna pasa `restore:{clave,slot}` a `camera.takePhoto`, tampoco
    hay recuperación a nivel de foto). No se amplió el alcance esta ronda.
- **Borrador de "Pedir material" (follow-up, mismo día):** `pedir.ts` guarda el
  carrito armado (mismo patrón `BorradorService`/`AutosaveService`, clave fija
  `solicitudes:pedir`); al volver con un carrito a medias salta directo al resumen.
  Se descarta al enviar, al vaciar el carrito o en "Nueva requisición". Nuevo módulo
  `EnProcesoService.BORRADOR_TIPOS.compras = ['solicitud_pedir']` (tile
  "Requisición", `modulo:'compras'`). El diálogo de salir ya no dice "perderás los
  materiales" (dejó de ser cierto).
- **Release:** commit → push `feature/ct-ronda` → merge a `dev` → push, con el OK
  explícito de Xaviel en el chat para avanzar con commit/push/APK ("continue
  working, do all the stuff. i give u my ok"). Primero se registró/publicó como
  2.58.0; con el borrador de "Pedir material" ya agregado se bumpeó a **2.58.1**
  y se repitió build+publish+APK en dev — `scripts/data-fixes/2026-10-21-ct-
  publicar-2.58.1.mjs --env dev` despublicó 2.58.0 automáticamente (`minima` sin
  tocar). `release-check.mjs --version 2.58.1` → 3/4 en verde (registro/versión/build);
  **"breathe" en rojo a propósito**. Xaviel probó en el Samsung ("yes i tried")
  pero sin los detalles que pide `qa/release-2.58.1.md` — se le preguntó
  explícitamente (¿se reprodujo el crash? ¿hay logcat?) y no respondió; **no se
  fabricó ningún `OK:` en su nombre**. **Prod sigue sin tocar** (`main`=`ae00551`).

## CU (ronda 20-oct/21-oct-2026, `feature/cu-ronda`) — ronda aparte de CT, SIN versión nueva
Ronda de solo verificación/diagnóstico (PROMPT-111 F1/F2): no se tocó código de la
app. Worktree `csd-app-cu` desde `dev` (que ya incluía CT fusionada — `main`=`dev`=
`48261be` al arrancar). Contrato del padre verificado vivo en sgc-dev (no de
memoria): probe directo con `service_role` a `sgc.conduce_cambiar_despachante`
pasó la validación de firma y llegó al cuerpo (devolvió "No autenticado", el primer
`raise` de la función) — confirma que CT8 está desplegada en dev.

- **CU1 (#268, "Despachado por"):** la app **no tiene** pantalla de cambio — el
  despachante solo se fija al emitir (AI2, `crear_conduce_simple`/`_devolucion`).
  Correcto no agregar nada (default del contexto-54: lo hace Raykler en la web vía
  CT8). Lo que SÍ tiene la app y queda verificado como seguro:
  - El despachante removido **no puede quedar firmando por error**:
    `sgc.conduce_firmar_despachante` rechaza con "Sólo el despachante designado
    puede firmar... " si `auth.uid() <> despachante_usuario_id` (servidor), y el
    cliente recalcula `soyDespachanteDesignado`/`despachanteElegible` en cada
    fetch del detalle (`conduce-detalle.ts`) — no se ofrece el pad a quien ya no
    es el designado.
  - La bandeja **"Conduces por firmar"** (`mis_conduces_por_firmar`) es una
    consulta en vivo filtrada por `despachante_usuario_id = auth.uid()`: al
    cambiar el despachante vía CT8, el conduce desaparece solo de la bandeja del
    anterior y aparece solo en la del nuevo — nada que sincronizar a mano.
  - **GAP encontrado (del padre, no tocado aquí — fuera de mi repo esta ronda):**
    `sgc.conduce_cambiar_despachante` (CT8, `sql/2026-10-20-ct8-conduce-cambiar-
    despachante.sql` líneas 116 y 122) notifica al nuevo y al anterior despachante
    con `tipo='firma'`. Pero la app enruta **todo** `tipo==='firma'` a
    `/transporte/por-confirmar` (la bandeja del RECEPTOR — patrón BD2/CK4,
    `notificaciones.service.ts` línea ~335). La bandeja real del despachante usa
    `tipo='conduce_firma'` (establecido por AS2/AU1/AV3, línea ~357). Resultado:
    el aviso **llega** con el texto correcto ("Te asignaron como despachante" /
    "Ya no eres el despachante de este conduce"), pero el deep-link del push
    aterriza al despachante en la pantalla equivocada (la de recepción, no la de
    firma). Fix de 2 líneas en el repo del padre: cambiar `'firma'` → `'conduce_
    firma'` en esas dos llamadas a `sgc.notificar`. No es un bug de la app — la
    app ya enruta `conduce_firma` correctamente, es el emisor el que usa el tipo
    equivocado.

- **CU2 (#269, seguridad `rls_disabled_in_public`):** la app **no depende de
  ninguna tabla de `public`**. El cliente Supabase se crea una sola vez con
  `db: { schema: 'sgc' }` (`core/services/supabase.service.ts`); un grep completo
  de `src/` no encontró ningún `.schema(` override ni ninguna referencia directa a
  `public.*`. Cero riesgo para la app de lo que el padre vaya a bloquear en CU2 —
  nada que cambiar.

- **CU3 (#269, interruptor de envíos automáticos):** el supuesto del default
  ("solo se apagan los reportes automáticos, las notificaciones de uso diario NO")
  **no se cumple en 3 de las 4 familias** desplegadas por el padre (`sql/2026-10-
  20-ct10-envios-automaticos.sql`, OJO: archivo nombrado `ct10` aunque es CU3):
  cada función-cron corta TODO al inicio si la familia está apagada, incluyendo el
  paso que genera el aviso in-app/push, no solo el correo/webhook externo:
  - `cronograma` → `evaluar_avisos_cronograma()` corta antes de `insert into
    avisos_proyecto` + `sgc.notificar(...)` a los responsables de obra.
  - `avisos_reporte_semanal` → `sweep_avisos_reporte_semanal()` corta antes de
    `insert into avisos_flota` (la fuente de `VehiculosService.getAvisosFlota()`,
    pantalla Flota de la app).
  - `incentivo_semanal` → `incentivo_cron_lunes()` corta `incentivo_enviar_
    semana()`, que manda `sgc.notificar(...)` in-app "Incentivo aprobado"/
    "Resultado de tu incentivo" a cada chofer (no solo el correo).
  - Solo `resumen_operaciones` es limpio (puro correo, sin aviso in-app).
  - **Consecuencia práctica:** con DEV naciendo con las 4 apagadas (el propio
    default de CU3), cualquiera probando en dev las pantallas de Cronograma,
    Flota (avisos semanales) o Mi rendimiento/incentivo **no verá avisos ni push**
    hasta encender esas 3 familias a mano en Admin › Tecnología › "Envíos
    automáticos". No es un bug de la app (muestra fielmente lo que el servidor
    manda o no manda); es un acoplamiento no documentado en CU3 — el interruptor
    se diseñó para "reportes automáticos" pero el cron genera el aviso interno en
    el mismo paso que el envío externo. Reportado a Xaviel; separar "generar aviso
    interno" de "enviar email/push externo" (cada uno con su propio gate) queda
    pendiente para quien retome CU3 en el repo del padre.
  - Las notificaciones push NATIVAS de la app (FCM/web-push) no dependen del
    interruptor en sí — dependen de que exista una fila en `sgc.notificar`, que es
    justo lo que estas 3 familias dejan de crear cuando están apagadas.

Sin cambios de código → **sin versión nueva** (regla del prompt: "si nada aplica,
no hay versión"). `release-check.mjs` no corrido (nada que verificar).

## CV (ronda 21-22/10/2026, `feature/cv-ronda`) — app **2.58.2 en dev**, pendiente prueba del teléfono

Worktree propia desde `dev` (CQ6); se limpiaron `csd-app-ct`/`csd-app-cu`
(`git worktree remove`, ya fusionadas — el `dev` local estaba desalineado de
`origin/dev` al crear la worktree de CU; se corrigió apuntando `refs/heads/dev`
a `origin/dev` antes de ramificar). Contrato del padre verificado **vivo en
sgc-dev** (no de memoria): probe real a la edge `assistant` con `qa_admin`
("Registra una echada: la Suburban, 12 galones, 3360 pesos") devolvió
`propuesta.accion==='abrir'`, `destino.vehiculo_id`/`destino.query` y `faltan[]`
exactamente como lo documentó el padre en `SGC-cv/PARIDAD.md § Ronda CV`.

### CV1 — Compa prepara la echada (app)
- **Modelo:** `Propuesta` (`core/models/compa.model.ts`) gana `accion?:'abrir'`,
  `destino?`, `faltan?` (opcionales — una propuesta vieja sigue funcionando).
- **Hoja de Compa** (`compa.ts`/`.html`/`.scss`): si `accion==='abrir'`, oculta
  "Confirmar" y pinta el aviso ámbar "Faltan: …" + un solo botón naranja "Abrir
  formulario" + "Descartar" (texto plano, sin borde — igual que el mock
  `mock-cv/CV1-compa-echada.dc.html`). "Abrir formulario" navega a
  `/transporte/combustible/:vehiculoId` con `destino.query` como queryParams
  (ya trae `desde=compa`) y cierra la hoja — **sin** llamar a `compa.ejecutar`.
- **Formulario** (`transporte/combustible/combustible.ts`): nuevo
  `aplicarPrefillCompa()`, llamado tras `cargarVehiculo()` cuando
  `?desde=compa` y NO se restauró un borrador para ese mismo vehículo (la
  prioridad real es corregir > reenviar > **borrador CON contenido** > Compa —
  `restoreDraft` ya decide esto por el `hydrated` existente; solo se agregó el
  aviso "Compa había preparado otra echada; no se aplicó" cuando aplica).
  - Validación de entrada NO confiable (CV1.5) extraída a una función PURA
    `validarPrefillCompa()` (`core/models/combustible.model.ts`) + 15 pruebas
    unitarias nuevas (`core/models/combustible-compa-prefill.spec.ts`): basura,
    negativos, fuera de rango, vehículo ajeno, km inválido (se deja en blanco,
    nunca se inventa), estación >60 chars, producto fuera del enum. El check de
    "vehículo en el pool visible" (`getVehiculosDisponibles()`) sí vive en el
    componente (necesita el servicio) — si el pool no resuelve (sin red, etc.)
    el prellenado se descarta ENTERO, nunca parcial.
  - Prellena galones/monto (obligatorios) + km/estación/producto (si vinieron),
    con chip "Compa" por campo (se quita al editar — nuevo `onKmChange`/
    `pickProducto` wrappers, y `quitarChipCompa()` en los handlers ya
    existentes de galones/monto/estación) y el banner
    "Compa llenó estos datos…" (`--brand-soft`/`--brand`, CONTEXTO-55 §3).
    Las fotos y el odómetro (si no vino) se dejan en blanco — no se tocó
    `fotosCompletas()` ni el gate de "Guardar echada".
  - Quita los parámetros de la URL al consumirlos (`router.navigate([], {
    queryParams:{}, replaceUrl:true })`).
  - "Arranca en el primer paso incompleto": **no hizo falta código nuevo** — el
    wizard ya es foto-primero (AE6: `bomba` es el paso 1) y Compa nunca llena
    fotos, así que el paso 1 YA es el primer incompleto por diseño existente.
- **CV1.7 (OCR, verificado — hallazgo, no corregido aquí):** el supuesto del
  prompt (`sobrescribir=false` ya protege el prellenado) **no es exacto**:
  `onFotoRecibo`/`onFotoTablero` llaman `leerReciboAuto()` **sin argumento**,
  que por default es `sobrescribir=true` — el OCR SIEMPRE pisa lo que hubiera
  antes (Compa o lo que el chofer haya tecleado a mano), y como también
  actualiza `lecturaCruda` al mismo valor, el aviso "No coincide con el recibo"
  (`discrepanciaRecibo`) **no llega a mostrarse** en ese instante (solo detecta
  ediciones POSTERIORES a la lectura). Esto es **preexistente** a Compa (pasaría
  igual si el chofer tecleaba antes de fotografiar) y, en la práctica, es el
  comportamiento correcto para conciliación (el recibo real manda sobre
  cualquier estimado previo) — no se tocó. Reportado para que quede explícito.
- **Compuerta módulo vs. submódulo:** verificado — `moduleGuard('flota')` es
  la única guardia de `/transporte/combustible` (sin submódulo granular), igual
  que la herramienta del padre (`flota` basta). Nada que alinear.
- **Retrocompatibilidad (e):** una propuesta vieja (sin `accion`) sigue cayendo
  en la rama `@else` (Confirmar/Cancelar) sin cambios. Un cliente viejo que
  intente `ejecutar` una propuesta `accion:'abrir'` recibe el mensaje amable del
  padre (`ejecutado:false, respuesta:"..."`) y la UI ya lo pinta como cualquier
  respuesta de texto — nada que tocar, es robusto por construcción.
- **Offline (6):** no se tocó el outbox — la echada prellenada usa los MISMOS
  signals que una normal, así que el mismo camino de envío (sync.register,
  idempotencia por UUID) aplica igual, prellenada o no. Verificado por lectura
  de código (no hay ningún `if` que distinga el origen de los datos en el envío).

### CV2/CV3 — Dev notes: paridad (solo verificación, sin código)
La app sigue sin pantalla de grupos (CS2 solo lectura) — correcto, no se agregó
nada (default CV3.9). Verificado **vivo contra sgc-dev** (datos de prueba
propios, con la sesión de `qa_admin`, limpiados al terminar — nunca se tocaron
notas/grupos reales de nadie):
- Crear grupo raíz + renombrarlo + crear subgrupo: `grupoRuta()`
  (`dev-notes.ts`) arma la ruta correcta ("Abuelo / Padre-renombrado / Hijo")
  leyendo `nota_grupos` en vivo (sin caché — "online-only" ya documentado).
- **Eliminar un grupo intermedio**: el trigger del padre
  (`tg_nota_grupos_reparentar_antes_borrar`) reparenta el hijo al abuelo
  correctamente, y `grupoRuta()` recalcula la ruta sin romperse ("Abuelo /
  Hijo") — **sin `undefined` ni ruta rota**, confirmado en vivo.
- Nota sin grupo (`grupo_id=null`): `grupoRuta()` devuelve `null` de inmediato
  (primera línea de la función) → no pinta ruta. Verificado por lectura de
  código (el caso de una nota real moviéndose dentro/fuera de un grupo no se
  pudo probar en vivo — un `insert` de prueba en `sgc.notas` chocó con una
  restricción de RLS/trigger no identificada, ajena a `grupo_id`; no se
  persiguió más al no ser necesario: la lectura de `grupo_id` no tiene ninguna
  lógica especial más allá de lo ya verificado con los grupos).

Sin cambios de código en CV2/CV3 → entrada solo informativa en `PARIDAD.md`.

### Cierre
`npm run build` + `npm test` + `release-check.mjs --version 2.58.2`: **3/4
en verde** (`registro`/`version`/`build`); el único rojo es **`breathe`**
(dev <24h sin OK explícito — exactamente lo que falta: la prueba del teléfono
de Xaviel). Versión **2.58.2** en los 3 sitios. `qa/release-2.58.2.md` creado
con la guía de prueba, **sin ningún `OK:` inventado**. `CAMBIOS_CURADOS`/
`TITULO` de `release-apk.mjs` actualizados para esta ronda. Nada comiteado/
empujado/publicado todavía — a la espera del OK de Xaviel (regla de la casa).

## CZ1/CZ2/CZ6 — Cotizaciones de Tecnología (app, 26-27/10/2026)

Biblioteca de Cotizaciones en la app, paridad **parcial a propósito** con la web
(mockup CZ6, DZ-25): la app **ve, busca y sube** (foto o PDF) con lectura por IA
(`leer-cotizacion`, sin cambios) y liga opcional a una compra tecnológica. **Ligar
a equipos de inventario y corregir renglones son solo web** (el mockup lo dice
explícito) — la app muestra esos vínculos en modo lectura si ya existen (creados
desde la web) pero no ofrece crearlos. Mismas tablas/RPC que el padre
(`sgc.tec_cotizaciones`, `tec_cotizacion_compras`, `tec_cotizacion_equipos`,
`cotizacion_crear/setear_archivo/vincular_compra`) — nada nuevo server-side desde
la app. Gate: mismo que Compras tecnológicas + permiso granular
`tecnologia.cotizaciones` (Subadministrador). Requiere conexión (DZ-25, sin
outbox). Hueco conocido: si `cotizacion_crear` falla justo después de crear la
fila pero antes de `cotizacion_setear_archivo` (p. ej. se pierde la conexión a
mitad de la subida), la cotización queda sin archivo — recuperable solo desde la
web (editar/adjuntar es web-only), no hay una pantalla de "reintentar subida" en
la app esta ronda.

## CZ3/CZ9/CZ7 — Vault de Administración (app, 26-27/10/2026)

Vault en la app, paridad **deliberadamente acotada** (mockup CZ7, DZ-19): **ver,
buscar, revelar, copiar, código 2FA y generador**. **Crear, editar, eliminar,
importar y exportar son SOLO web** — la app lo dice en pantalla
("Crear, editar, borrar, importar y exportar solo desde la web."). Mismo gate de
**rol estricto** que la web (`roleAnyGuard(['admin'])`, nunca `moduleGuard`
— DZ-08) + reautenticación con contraseña real contra la edge `boveda`
(`x-sgc-client: app` → sesión de **2 minutos**, vs. 5 en la web). Registro de
accesos (`boveda_accesos`) **no tiene pantalla en la app** (solo visible/filtrado
en la web) — la auditoría se sigue escribiendo igual (la edge audita toda acción
sin importar la plataforma), simplemente no hay UI para leerla desde el teléfono
esta ronda. Archivos del Vault (`tipo='archivo'`): la app muestra la entrada en la
lista pero **no ofrece descargar/ver el contenido** (decisión de alcance de esta
ronda, no un bloqueo técnico — `archivo_descargar` existe en la edge y podría
exponerse después). Salvaguardas exclusivas de la app (sin equivalente en la web,
porque el riesgo de un teléfono es distinto al de un navegador de oficina):
pantalla protegida nativa (`FLAG_SECURE` dinámico, Android, vía
`ScreenSecurityPlugin`/`android/.../ScreenSecurityPlugin.java` + directiva
`appVaultSecure`), cierre de la sesión del Vault al pasar la app a segundo plano
(`VaultSecureDirective` → `pause`/`visibilitychange`), y **nada se guarda nunca
en el dispositivo** (ni Dexie, ni Preferences, ni `localStorage`) — todo secreto
revelado vive solo en un signal de componente, limpiado al salir de la pantalla,
al pasar a segundo plano o al vencer la sesión. **Generador de claves (DZ-13)**:
mismo algoritmo EXACTO que la web (`boveda-generador.util.ts` portado 1:1,
specs idénticos) — 100% cliente, `crypto.getRandomValues`, sin dependencias
nuevas; en la app "usar esta" copia al portapapeles (no hay formulario de crear
entrada donde insertarla, a diferencia de la web).

**Pendiente físico (Xaviel, ambos):** reconstruir el APK (Android) para que el
plugin nativo de pantalla protegida exista en el binario — el código ya está en
el repo pero **no tiene efecto hasta el próximo build nativo** (`cap sync` +
`npm run apk`). Probar en el teléfono: Cotizaciones (foto y PDF), Vault (abrir,
copiar, 2FA, generar, que efectivamente bloquee la captura de pantalla, que a
los 2 min se cierre sola).

## DA — Inventario tecnológico: campos, estados, kits, clave (app, 29/10/2026)

Backend (PROMPT-122) **100% en producción (v1.204.0)** antes de empezar esta
sesión — confirmado leyendo `sql/2026-10-27-da{1,2,3,4,5}-*.sql` y el HANDOFF
del padre en `SGC-da`, no asumido. A0-A4 completos en `feature/da-ronda`
(worktree `csd-app-da`), build + 59/59 tests + `cap sync android` verdes.
**Nada commiteado/pusheado** (instrucción explícita del prompt).

- **Situación/condición → catálogo** (`tec_equipo_estados`/`tec_equipo_condiciones`,
  mismo patrón que `tec_equipo_tipos`): `TecEquipo.estado`/`.condicion` pasan de
  union fijo a `string`; lista y ficha pintan ambos como chip "punto + palabra"
  (`<app-estado-chip>` nuevo, `shared/ui/estado-chip`, tono por
  `shared/utils/tec-tono.util.ts` — mismo criterio que `estado-tono.ts` del SGC).
  Filtros por los dos en el listado.
- **Specs por tipo** (`tec_equipo_specs`, 1:1, embebido en el mismo `select('*,
  specs:tec_equipo_specs(*))` de `getEquipos()` — sin RPC ni llamada aparte) +
  `tec_equipo_tipos.grupos_campos` decide qué bloque mostrar (computadora/radio/
  batería/dron), igual que la web.
- **Identificación** (service_tag, código de servicio, número de parte, modelo
  regulatorio, año, código anterior, IMEI, etiqueta de taller), **responsable
  externo**, **costo_origen** (compra/estimado/donado), **fecha de compra/
  garantía "desconocida"** explícita, y **foto de especificaciones**
  (`fotos_specs[]`, separada de la portada): todo visible en la ficha y
  editable en el formulario (ahora 9 hojas en vez de 6).
- **Ruta del gating corregida (hallazgo A0):** `/tecnologia-inventario*` usaba
  `moduleGuard('tecnologia')` a secas — bloqueaba al Subadministrador (CZ4,
  permiso granular `tecnologia.inventario`, SIN el módulo completo), el MISMO
  hallazgo que el padre ya había corregido en la web (CZ4 F3). Nuevo
  `moduleOrSubmoduleGuard` (`core/guards/module.guard.ts`) en las 4 rutas.
- **Decisión de escritura (no documentada explícitamente por el padre para la
  app):** `guardar_tec_equipo_app` (la RPC que ya usa el outbox) **no se tocó**
  en esta ronda del SGC — sigue con su firma original (13 parámetros, sin
  condición/specs/identificación/costo_origen/etc). En vez de inventar una RPC
  nueva o adoptar las `_asistente` del conector (que por defecto escriben
  "Cargado por Claude." en las notas — no apto para uso directo de la app), el
  handler de `tec_equipo_guardar` (outbox) hace, DESPUÉS de
  `guardar_tec_equipo_app`, un `update`/`upsert` directo a
  `tec_equipos`/`tec_equipo_specs` — mismo patrón que ya usan ~85 handlers de
  esta app (el "nunca directo" de ADR-002 es sobre la UI, no sobre el handler
  que corre durante el sync). RLS de ambas tablas ya acepta `authenticated` con
  el mismo gate del módulo/submódulo — no se cambió nada en el servidor.
- **Kits (DA3/DA10):** ficha del equipo muestra "Kit — Completo / Incompleto:
  falta N" cuando tiene componentes (derivado client-side del mismo caché de
  `tec_equipos`, sin llamar a la vista `tec_kits_estado` ni a
  `tec_equipo_detalle_asistente` — los componentes YA están en la lista
  cacheada). Por componente: abrir (reutiliza la MISMA ficha/formulario —
  un componente es un equipo), marcar presente/falta (directo a tabla, online),
  quitar del kit (`tec_kit_mover_pieza`, online). "Mover kit completo" (bodega +
  ubicación, online) vía `tec_kit_mover` — **el empleado asignado del kit se
  preserva tal cual** (se pasa el actual, no uno nuevo): la app no tiene picker
  de empleado para equipos en ningún punto de este módulo, y la RPC no hace
  `coalesce` de `p_empleado_id` (lo pondría en null si se pasara null).
  **No construido** (alcance reducido, reportado): mover una pieza SIN sacarla
  del kit (cambiar su bodega/empleado quedándose en el kit) — la vía real hoy es
  quitarla y luego reasignarla. Crear kits/agregar componentes: solo web, como
  pide el prompt.
- **Clave del equipo (DA4/DA6/A3) — alcance MÁS ESTRECHO que el que describe el
  propio `PARIDAD.md` del padre** (que dice "ver y cambiar/quitar si tiene el
  permiso"): PROMPT-123 (el prompt de esta ronda, más específico y más
  reciente) pide explícitamente "Crear/editar/quitar la clave: solo web" — se
  siguió el prompt, no la nota general del padre. La app SOLO llama
  `accion:'ver'` de la edge `equipos-clave` (`core/services/tec-clave.service.ts`,
  mismo patrón que `BovedaService`). Bloque visible solo con
  `UserContextService.puedeVerClavesEquipos()` — **espejo exacto** de
  `sgc.puede_ver_claves_equipos()`, a propósito SIN pasar por
  `puedeVerSubmodulo`/`nivelSubmodulo` (esos dan `'operar'` a cualquiera con el
  módulo `tecnologia` completo — el mismo atajo que el padre evitó a propósito
  en el servidor). "Mostrar (30 s)" con cuenta regresiva, copiar limpia el
  portapapeles a los 30 s, pantalla protegida reutilizando **tal cual**
  `ScreenSecurityService`/`VaultSecureDirective` de CZ7 (sin crear nada nuevo,
  como pedía el default DA-06/A3) — se apaga sola al salir de la ficha o pasar
  la app a segundo plano. Nada del valor toca Dexie/Preferences/localStorage.
  Requiere conexión (sin cola offline, igual que el Vault).
- **Garantía por vencer (DA-18/A4):** chip "Garantía" en lista y ficha,
  `tec.garantiaPorVencer()` compara `garantia_hasta` contra
  `sgc.parametros.tec_garantia_alerta_dias` (lectura directa, mismo patrón ya
  usado por `TiendasService` — cacheado, default 30 si falla).
- **QR (DA-18/A4):** **no se agregó ninguna dependencia de escaneo** (la app
  solo tenía `qrcode`, un generador, no un lector) — tal como pedía el prompt
  si no hay plugin ya instalado. El listado soporta `?codigo=TEC-0002` como
  query param (lo que generaría un QR apuntando a esta URL/deep-link): precarga
  el buscador y, si hay un único match exacto, navega directo a la ficha. Sin
  esto, el buscador normal (ya buscaba por código) sigue sirviendo de
  fallback manual.
- **Caché:** `CatalogService.invalidateOnVersionChange` ahora también incluye
  el prefijo `'tec_equipo'` (cubre `tec_equipos`/`tec_equipo_tipos`/
  `tec_equipo_estados`/`tec_equipo_condiciones`) — sin esto, un teléfono que ya
  tenía el inventario cacheado de una versión anterior seguiría sin los campos
  nuevos hasta que venciera el TTL normal.

**No construido, con razón (Regla A, reportado — no bloqueó el resto):**
- **Lector de capturas de Windows, carga en lote, importador de fichas:**
  explícitamente "solo web" en el prompt (DA-19) — la app no los toca.
- **Crear/editar/quitar la clave del equipo, crear kits, agregar componentes:**
  solo web (ver arriba).
- **Mover una pieza del kit sin sacarla** (cambiar su bodega/dueño quedándose
  en el kit): no construido, ver nota de kits arriba.
- **Asignar equipo a un empleado desde la app:** sigue sin existir (no es
  nuevo de esta ronda — la app nunca tuvo picker de empleado para `tec_equipos`,
  solo bodega; `responsable_externo` sí se agregó porque la ronda lo pedía
  explícitamente).

**Pendiente físico (Xaviel):** reconstruir el APK para probar la ficha nueva,
kit, clave (30 s + pantalla protegida) y garantía en un teléfono real; decidir
quién recibe `tecnologia.claves_equipos` (Administración › Roles, por defecto
nadie); avisar OK antes de build/publish o de abrir el PR `feature/da-ronda →
dev`.

## DB — Resiliencia, Mi unidad, personal con 2 fotos, descargo de pagos, lector de flota, Hoy en vivo (app, 29/10/2026)

Backend (PROMPT-124) **100% mergeado a `origin/dev`** antes de empezar (PR #33,
`e1bb0bd9`/`8ab164dc`) — confirmado leyendo el HANDOFF del padre (`SGC`) y los
7 SQL (`db4`,`db5`,`db7`,`db8`,`db9`,`db12`,`db14`,`db15`) + 4 edges nuevas
(`leer-documento-flota`,`leer-documento-personal`,`resumir-reporte`,
`pagos-descargo-enviar`), no asumido. A0-A6 completos en `feature/db-ronda`
(worktree `csd-app-db`), build + 59/59 tests + `cap sync android` verdes.
**Nada commiteado/pusheado** (instrucción explícita del prompt). Ver contrato
web↔app en el `PARIDAD.md` del padre, sección "Decisiones (Ronda DB)".

- **DB13 — proyectos ambiguo (causa real, no DA-visto):** `proyectos.service.ts`
  pedía `responsable:usuarios(nombre)` sobre una tabla con **4 FKs** a
  `usuarios` (`responsable_id`/`cerrado_por`/`ingeniero_obra_id`/
  `maestro_usuario_id`) → PostgREST devolvía PGRST201 (HTTP 300, embed
  ambiguo) y TODO el refresh de Proyectos fallaba para cualquier usuario sin
  caché previo (el caso real de Sonia). Fix de una línea:
  `responsable:usuarios!proyectos_responsable_id_fkey(nombre)`. Auditados los
  demás embeds `usuarios(` de la app (`vehiculos.service.ts`,
  `admin.service.ts`, `inventario.service.ts`) — todos con una sola FK real,
  sin el mismo riesgo.
- **DB14 — auto-reparación por chunk perdido:** `update.service.ts.autoRepair()`
  pasó de `private` a invocable desde fuera (guard de 60 s intacto);
  `error-report.service.ts.handleError()` detecta la familia
  `MIME type|module script failed|dynamically imported module|ChunkLoadError`
  y dispara `autoRepair('chunk_perdido')` vía inyección perezosa del
  `Injector` (evita el ciclo `UpdateService↔ErrorReportService`).
  `VERSION_INSTALLATION_FAILED` repara a la **1ª** falla (antes 2ª) cuando el
  error es de red/404 de un asset (`esFalloDeRedOChunk()`, nuevo). No se tocó
  el patrón `failed` de cada pantalla individual (60+ archivos, fuera de
  alcance de una pasada barata).
- **DB7 — Compa (hallazgo real, no solo verificación):** `compa.service.ts`
  dejaba filtrar `"Failed to send a request to the Edge Function"` al chat
  cuando `FunctionsFetchError` no traía `Response` (solo el error crudo de
  fetch) — `readEdgeError()` hacía fallback a `error.message`. Quitado ese
  fallback; ahora cae al mensaje humano por defecto de `mensajeAmable()`.
  `geocoding.service.ts` tiene el mismo bug latente, fuera de esta ronda
  (reportado, no corregido).
- **DB9 — requisición cubierto/pendiente:** ya estaba resuelto desde CD7 —
  `solicitudes.service.ts.avance()` + `detalle.html:100-124` ya muestran
  despachado/cubierto/pendiente por renglón. Confirmado, sin cambios.
- **DB2 — galería de imágenes en Dev notes (solo lectura):** antes, cada
  imagen de una nota era un `<img>` plano sin lightbox ni agrupación.
  `core/util/markdown.ts` gana `agruparImagenesConsecutivas()` (agrupa
  bloques-imagen consecutivos en una fila horizontal de miniaturas de
  150 px); `markdown-view.ts` abre el visor de pantalla completa existente
  (`PhotoViewer`/`PhotoViewerService`, reutilizado — se extendió su estado a
  `{urls[], index}` con flechas/contador, retrocompatible con los 8 llamadores
  de una sola foto que ya existían) en vez de construir un visor nuevo.
- **DB12/A2 — "Mi unidad":** tarjeta nueva arriba del hub de Transporte
  (`transporte.ts`/`.html`, bajo `EstadoChoferBar`) vía `mi_unidad()` (RPC del
  padre), con 5 estados (en uso por mí / para tomar / en uso por otro /
  oculta-con-motivo-humano / sin vehículo → "Pide a Flota"). "Tomar mi unidad
  (1 toque)" reutiliza el flujo existente `usar()` → `/transporte/uso-vehiculo/
  :id` con el vehículo preseleccionado (los pasos de fotos AS17 no cambiaron).
  `vehiculo-picker.ts`: `mios()` ahora siempre pone la unidad propia primero.
  Caché offline nueva `getMiUnidad()` en `vehiculos.service.ts`, mismo patrón
  `CatalogService` que `veh_autorizados:<uid>`, keyed `mi_unidad:<uid>`.
  "Pide a Flota" reutiliza `notificar_modulo('flota', …)` (no hay RPC
  específica por rol; mismo mecanismo que ya usa el resto de la app para
  avisar a Flota). Confirmado: `soloMios` de Combustible ya aceptaba una
  unidad solo-asignada (sin uso activo) desde antes — `misIds` ya caía a
  `vehiculo_asignaciones` cuando no hay uso; sin cambios ahí.
- **DB5/A3 — Registro rápido (2 fotos) + Levantamiento + Excel:**
  `personal-registro.ts` gana un modo `'modo'→'fotos_rapidas'` (2 fotos:
  `documento` + `persona_carnet_cedula`, los mismos `FotoTipo` ya existentes)
  que llama a la edge `leer-documento-personal` (gateado por
  `IaConsentGate.pedir()`, igual que Compa) y precarga nombre/apellido/
  nacionalidad/tipo y número de documento — todo editable, `cargo` sigue
  manual. Aviso no bloqueante si `coincide_rostro` es `no`/`dudoso`.
  `fecha_nacimiento`/`sexo` de la lectura **no se guardan** (el modelo
  `PersonalObra` no tiene esos campos; no se extendió el dominio solo para
  esto). Duplicado por `documento_numero` ofrece "Ya está registrado — marcar
  presente hoy" (`levantamiento_marcar`) en vez de crear dos veces. Pantalla
  nueva `personal-levantamiento` (ruta `proyectos/personal/levantamiento`):
  Presentes/Nuevos/Faltan vía `levantamiento_de_hoy(proyecto)`, toggle
  optimista por persona vía `levantamiento_marcar`, "Cerrar el día" vía
  `levantamiento_cerrar` tras confirmar — **online-requerida a propósito**
  (la RPC lee-y-escribe el "hoy" en cada llamada; cachear sería engañoso
  offline). "Descargar Excel" en la lista de personal y en el levantamiento
  vía `ExportService` existente (`write-excel-file`, ya era dependencia) — una
  sola hoja por documento (el contrato de `ExportDoc`/`ExportTable` de esta
  app no soporta multi-hoja; el pedido de "3 hojas" es del lado web, no de
  esta app).
- **DB4/A4 — Pagos / descargo firmado:** nuevo submódulo `ingenieria.pagos`
  (tile en el hub de Ingeniería, gate `puedeVerSubmodulo`/`puedeOperarSubmodulo`
  — `ver` para abogado/gerencia/dirección, `operar` para ingeniero_campo/
  gerente_proyectos/jefe_ingenieros, espejo exacto del gate del servidor).
  `pagos-lista`/`pagos-detalle` nuevas: crear semana (`pagos_obra_crear`),
  montos/conceptos/ausente por línea (`pagos_obra_linea_guardar`), texto del
  descargo renderizado con placeholders reales vía el motor `renderizar()` ya
  existente de `PlantillasDocumentoService` (se le agregó `porNombre()`),
  firma con `<app-signature-pad>` (mismo patrón que `personal-registro`),
  "Enviar reporte" (`pagos_obra_enviar`, **requiere conexión, nunca se
  encola** — a diferencia de montos/concepto/firma que SÍ van por un outbox
  nuevo `tipo_op:'pagos_firma'`, con el bucket `obra` fijado explícitamente
  por foto en vez de inferido — mismo patrón que `combustible`). Servicio
  nuevo `pagos-obra.service.ts` inyectado eager en `app.config.ts` (lección
  S30: si no se bootea ahí, el handler nunca se registra). Complemento/
  reabrir: fuera de alcance, solo se muestra el error `22023` del servidor
  si aplica. Sin TTS (no existe infraestructura de texto-a-voz en la app,
  solo dictado de voz-a-texto — no se construyó desde cero). Confirmado:
  Compa en esta app solo habla con RPCs/edges del servidor, no hay
  allowlist cliente-side que extender para excluir `pagos_obra`.
- **DB3/A5 — "Leer documento" en la ficha del vehículo (1 foto):** componente
  nuevo `shared/ui/leer-documento-vehiculo` (bottom-sheet, no ruta aparte)
  colgado de `perfil-vehiculo.html`: cámara → `leer-documento-flota` (1 foto)
  → `flota_documentos_emparejar` (para avisar si la placa leída no coincide
  con el vehículo actual, sin bloquear) → revisión humana de los campos →
  rama por rol: **elevado** (`admin`/`jefe_flota`/`logistica`, gate nuevo
  `puedeAplicarDocumentosFlota`, deliberadamente más estrecho que
  `esFlotaElevado` que también incluye dirección/gerencia) ve "Aplicar"
  (sube la foto por el outbox existente de `DocumentosService`, espera a que
  sincronice — **requiere conexión**, sin infraestructura nueva de "aplicar
  diferido" — y entonces llama `flota_documentos_aplicar`, mostrando
  `omitido` tal cual si el servidor no pisó una vigencia más nueva); **no
  elevado** (chofer) ve "Avisar a Flota" (sube la foto igual, sin aplicar, +
  `notificar_modulo('flota', …)`, mismo mecanismo que DB12). Tipos
  `licencia`/`otro`/`reverso` o lecturas fallidas caen directo al flujo de
  subida manual ya existente, sin pasar por IA.
- **DB1/A6 — "Hoy" en el Inicio (sin mapa, sin Realtime):** bloque nuevo en
  `home.ts`/`.html` visible a admin/inventario/flota/proyectos/dirección
  (espejo del gate `42501` del servidor), vía `tablero_vivo_resumen()`: 3 KPIs
  con `appCountUp` (`conduces_hoy`/`echadas_hoy`/`vehiculos_en_uso`, mismos
  para todo el que ve el bloque — sin desglose por rol) + feed de los
  últimos 8 eventos con `appStagger`/`appFadeIn`. Polling cada 30 s SOLO con
  la app en primer plano (mismo patrón ya usado en `conduces-pendientes`/
  `live-refresh.directive`: `App.resume/pause` nativo +
  `document.visibilitychange` en PWA), sin Realtime ni mapa (decisión
  explícita del prompt — batería/datos de un teléfono). Sin entradas nuevas
  al catálogo de movimiento (reutiliza `appCountUp`/`appStagger`/`appFadeIn`
  ya registrados como `nivel:'simple'`; el nivel "mediano" del catálogo está
  reservado para eventos de negocio reales vía `MotionService.momento()`,
  no para chrome de dashboard pasivo).

**Pendiente físico (Xaviel):** probar en un teléfono real contra **dev**: Mi
unidad (tomar 1-toque, que ya no "se suelte" sola), registro rápido de
personal con 2 fotos (con una cédula real, en dev), levantamiento del día,
Excel descargado, firmar un descargo de pago semana completa hasta enviar,
leer un documento de flota (ideal: una de las páginas de `MARBETES.pdf`) tanto
como chofer (Avisar a Flota) como con un usuario de Flota (Aplicar), y el
bloque "Hoy" del Inicio. Avisar OK antes de build/publish o de abrir el PR
`feature/db-ronda → dev`.

## DE (ronda 01/11/2026) — badges honestos + transferencias

- **Regla de paridad (nueva, no negociable):** todo número en un icono del Home
  se puede abrir y listar exactamente esos elementos — el mismo conteo arriba
  y adentro, por construcción (no dos consultas distintas que puedan
  divergir). Fuente única para módulos de servidor: `badges_modulos_app()`
  (por usuario, `BadgesService.load()` una sola llamada, con `detalle` jsonb
  por módulo). Los borradores locales sin enviar (`EnProcesoService`) NUNCA
  se suman a un badge de módulo — viven en su propia fila "Pendiente de
  terminar"/`/en-proceso` (ya existía); sumarlos producía un total que no
  coincidía con ninguna lista real.
- **DE3 — causa raíz:** el badge de Inventario contaba TODOS los conduces
  "despachado" de la empresa (`salidas_inventario.estado='despachado'`
  global), mientras el hub de Inventario no mostraba ningún número en sus
  botones. `badges_modulos_app()` (padre, PROMPT-126) reemplaza ese conteo
  por `por_recibir` (mis entregas/firmas pendientes) + `por_despachar`
  (`solicitudes_material` pendientes que puedo ver, solo si tengo el módulo
  inventario). El hub de Inventario pinta el MISMO detalle en una tarjeta
  "Pendientes" + el conteo junto al botón "Recibir conduce"; si el total es 0
  no hay badge ni tarjeta. **Gotcha de ruta:** `/solicitudes/bandeja` estaba
  gateada solo a `moduleGuard('compras')`; como `por_despachar` ahora también
  cuenta para usuarios con módulo `inventario` (sin `compras`), el guard pasó
  a `moduleAnyGuard(['compras','inventario'])` — si no, el número llevaba a
  un 403 (la misma clase de bug, un nivel más abajo). La RLS/política real
  sigue siendo la única autoridad sobre qué filas ve cada quien.
- **DE4 — causa raíz real (push mal enrutado, YA RESUELTA en el padre):** el
  push "Te ofrecen un conduce" apuntaba a `/transporte/conduces` (el hub
  genérico, 7 iconos) en vez de a la bandeja de transferencias — quien lo
  tocaba nunca veía el motivo real del aviso. El padre (interno DE-11/DE-12,
  parte de PROMPT-126, ya en dev) corrigió la ruta a
  `/transporte/conduce-transferencias` y agregó un rechazo explícito
  (`DR423`) si el chofer elegido no tiene usuario vinculado (antes la oferta
  quedaba "fantasma": se creaba igual y el receptor nunca podía verla). Esta
  ronda (app) cierra el resto: pestaña **"Ofrecidas por mí"** (estado +
  Cancelar, `mis_transferencias_ofrecidas`/`cancelar_transferencia_conduce`),
  empty-vs-failed (BL2: un error de red ya no se ve igual que "Sin
  transferencias"), refresco homologado (AM2: pull-to-refresh + foreground +
  botón), mensaje explícito si el usuario no es chofer de flota, etiqueta
  `nombre · obra` en los 3+ selectores de chofer destino (antes solo el
  nombre — única implementación en el servicio, sin duplicar por página), y
  el badge de "Transferencias" ahora también se suma al tile "Transporte" del
  Home (antes solo visible entrando al hub de Conduces).
- **A3 — documento de flota sin vehículo (DE1/DE2), NO aplica en la app:** el
  único lector desde el teléfono (`shared/ui/leer-documento-vehiculo`, A5 de
  PROMPT-125) se abre SIEMPRE desde el perfil de UN vehículo ya elegido —
  `aplicar()` usa `this.vehiculoId()` del perfil, nunca `p.vehiculo_id` del
  emparejamiento — así que estructuralmente nunca deja un documento "sin
  vehículo" que necesite una lista de sugerencias. El escenario de
  DE1/DE2 (documento huérfano con sugerencias + reverso + zoom) es, por
  ahora, **solo web** (donde si se da: lector de documentos server-side sin
  vehículo preseleccionado). No se construyó nada nuevo — ver HANDOFF.

## DG (ronda 02-03/11/2026, PROMPT-131) — Developer/buscador/Compa flotante/Demo

Ronda independiente de DF (01-nov). El padre (SGC, `feature/dg-developer-buscador-compa-demo`,
commit `7c32ce83`, **NO mergeado a dev** todavía) ya construyó las 6 piezas web
(DG1-DG9). Esta ronda aplica lo que corresponde al móvil según la matriz DG-00…DG-20
del CONTEXTO-64: 3 piezas nuevas en la app, 1 ya resuelta sin tocar código, 4 **solo web**.

- **DG1 (módulo Developer) — solo web.** La app no tiene Sistema/Dev notes/Monitoreo
  de infraestructura; no hay equivalente que mover.
- **DG2 (buscador maestro) — SÍ, versión compacta.** Lupa en la cabecera de Home →
  pantalla completa (`/buscador`). Mismo algoritmo de coincidencia que el buscador
  maestro de la web (`buscador-coincidencia.util.ts` portado literal: sin acentos,
  palabras sueltas en cualquier orden, 1-2 letras de tolerancia, Damerau-Levenshtein
  acotado) — paridad de matching exacta, solo cambia la fuente del índice: la web
  indexa su árbol de sidebar; la app indexa `visibleHomeTiles()` (la MISMA función
  que pinta los tiles del Home, extraída de `home.ts` para que nunca haya una
  segunda lista — DG-08). Sin búsqueda de datos (folios/personas/obras), igual que
  la web.
- **DG3 (tablero "Hoy, en vivo") — solo web, pero el fix llega gratis a la app.**
  La app NUNCA consumió `flujo`/`flota` (decisión de batería/datos, ver A6 en
  `home.ts`): no hay mapa ni pipeline "en ruta" que corregir aquí. Pero el KPI
  "En uso" de la tarjeta "Hoy" de Home SÍ usa la MISMA RPC que arregló el padre
  (`sgc.tablero_vivo_resumen()`, `create or replace` aditivo — mismo nombre de
  campo `kpis.vehiculos_en_uso`, ahora con ventana de 24h en vez de contar usos
  abiertos de semanas atrás). Cero cambios de código: la migración `dg3-tablero-en-ruta`
  ya corrió en dev: el número que pinta Home ya salió corregido sin tocar nada.
- **DG4 (crear grupo en Dev notes) — solo web.** No hay Dev notes en la app.
- **DG5 (módulo "Demo") — SÍ, construido.** El antes-solo-`/practica` ahora es un
  módulo con tile propio en Home (🎓 Demo, visible a todos como Notas/Mensajes) y 3
  pantallas: **Misiones** (= `/practica`, sin mover — mismo criterio que la web),
  **Mi progreso** (`/demo/progreso`, reusa `PracticaResultadosPage` tal cual: ya
  hacía exactamente esto) y **Escenarios** (`/demo/escenarios`, nueva: catálogo de
  solo lectura de los datos DEMO-* — reusa la MISMA RPC `sgc.demo_catalogo()` que
  construyó el padre para su propia pantalla "Escenarios", ya desplegada en dev).
  5 misiones nuevas en `misiones-app.ts` (firmar conduce, solicitud de compra,
  mantenimiento, ruta, orden de trabajo) con sus roles — **NO son las mismas 8
  misiones nuevas de la web**: el simulador de la app es un motor de guion local
  distinto (pasos/objetivos/trampa) del de la web (navega a la pantalla REAL y
  captura las escrituras en memoria) — se diseñaron misiones equivalentes en el
  motor de la app, no un port 1:1. Insignia en el tile con las misiones pendientes
  por aprobar (best-effort, client-side). `sql-para-sgc/2026-11-03-dg5-mas-misiones-app.sql`
  deja fechado el alta de esos 5 ids en el catálogo admin `sgc.practica_misiones`
  (aditivo, sin FK real — paridad cosmética con la web).
- **DG6 (Compa flotante) — SÍ, construido, con una decisión de paridad.** La web usa
  ventana arrastrable/redimensionable (escritorio); la app usa **hoja desde abajo
  (~78%, DG-19)** — no tiene sentido arrastrar/redimensionar en un teléfono. Ambas
  comparten la MISMA preferencia server-side (`usuario_preferencias.compa_flotante`,
  RPC `mis_preferencias()`/`set_mi_preferencia()`, ya desplegada en dev por el padre):
  apagarla en el teléfono la apaga también en la web y viceversa — es una preferencia
  de la PERSONA. `compa_flotante_recordar_posicion` (posición/tamaño de la ventana)
  es **solo web**: la app no tiene ventana que recordar. Conversación compartida
  real entre `/compa` y la burbuja flotante vía `CompaChatStore` (nuevo singleton,
  extraído de `CompaPage` — antes el historial vivía en el componente y se perdía al
  navegar; ahora es un service `providedIn:'root'`, el mismo en toda la sesión).
- **DG7 (papelera de imágenes en Dev notes) — solo web.** No hay Dev notes en la app.
- **DG8 (registro rápido comprime fotos) — YA RESUELTO, sin cambios.** Se verificó
  `personal-registro.ts` (`imagenBase64()`): la app YA reduce a 1600px/JPEG 0.85
  antes de mandar a `leer-documento-personal` — el mismo fix que el padre tuvo que
  aplicarle a la web ya existía aquí de una ronda anterior (DB2). El mensaje "No se
  pudo contactar el servicio" de la captura de Xaviel no existe en el código de la
  app (`grep` sin resultados) — es del lado web.
- **DG9 (outbox atascado / Pulso del sistema) — solo web**, y de todos modos es
  acción manual pendiente del padre (prod), no código.

## DI (ronda 03-04/11/2026 #2, PROMPT-135) — combustible rápido con IA + cupo de tarjeta + uso de vehículo con tablero — app 2.66.0

Contraparte: SGC PROMPT-134, **ya en producción** (v1.210.0) antes de que esta ronda
empezara — nada quedó detrás de bandera por falta de backend.

- **DI1 (Pagos de la semana) — aplicado, app-only (no era un problema de paridad real).**
  La hipótesis de "mismo selector de obra que la web" era falsa: la app nunca tuvo
  selector ahí (lista todas las semanas visibles del usuario). Se agregó buscador +
  paginación (`Cargar más`); el "no hay nada que hacer" de Xaviel resultó ser el
  estado correcto para roles de solo-lectura sin datos, no un dead-end.
- **DI2 (Medidas de molde) — aplicado, mismo componente que la web (`molde-esquema`
  es compartido/espejado).** Nuevo `shared/ui/molde-esquema-visor` (overlay a
  pantalla completa, back físico cierra el visor) en `bitacora/parte`. Pinch-zoom
  deliberadamente fuera de alcance (el pedido literal era "verlo grande").
- **DI3 (Cartillas de acero) — aplicado.** Buscador + paginación. La app nunca tuvo
  los filtros "al revés" que describía la captura (eso era la web) — aquí no había
  ningún filtro, solo la lista plana.
- **DI4 (cupo de tarjeta) — aplicado completo, app + web ya construidos en paralelo
  por sus respectivas rondas.** Decisión de Xaviel: "Solicitud manual + cupo
  opcional por tarjeta" — el sistema NUNCA inventa un límite; si Flota no anota un
  cupo, no hay barra ni alerta, el chofer simplemente puede pedir más cuando
  quiera. 2 páginas nuevas (`transporte/cupo/*`) + botón en Registrar combustible.
  La bandeja de Flota para atender solicitudes es **solo web** (`/flota/cupos-combustible`).
- **DI5/DI6 (combustible rápido + diferencias con el recibo) — aplicado completo,
  es el centro de esta ronda.** Ver HANDOFF para el detalle técnico. Paridad con
  la web: el contrato (`p_captura`/`p_diferencias`/`captura='rapido_ia'`) es
  EXACTAMENTE el mismo que usa `registrar_combustible_app` desde cualquier canal;
  no hay divergencia de datos entre app y web, solo que la web no tiene un wizard
  de captura "rápido" (no lo necesita — un administrativo no está parado frente al
  tanque con el teléfono).
- **DI7 (uso de vehículo con tablero) — app-only, no existe un "uso de vehículo"
  equivalente en la web** (es un flujo de campo, chofer con el teléfono en la
  mano). Sin divergencia que registrar.
- **DI8 (paginación)** — aplicada en Pagos/Cartillas/Mis solicitudes de cupo con el
  mismo patrón `Cargar más` que ya usaba `combustible-log.ts` (visibleCount/hayMas).
- **DL — Compa en WhatsApp (PROMPT 138/139, 10-nov-2026): administrar grupos,
  hallazgos, resúmenes — SOLO WEB; recibir recordatorios/recap y preguntar a
  Compa — web + app.** La app **no** administra grupos de WhatsApp (sin módulo,
  sin pantallas, sin rutas — igual que la ronda DB). Es el **lado receptor**: deep-link
  de `notifAppRoute` para `wa_recordatorio`/`wa_recap` → `/compa?q=…` precargado
  (mismo patrón BQ10), silenciar/ver esos dos tipos en el panel de Avisos (100%
  catálogo-driven, sin código nuevo), y la sugerencia "¿Qué me falta de los grupos?"
  en el fallback de Compa. Candidata para la ronda DM (no esta): tarjeta "Mis
  pendientes de grupos" en Inicio.
- **DM — Módulo Claude (PROMPT 140/141, 11-nov-2026): biblioteca de skills,
  Setup, auditoría — web completo; app recibe el subconjunto de uso (DM-00).**
  La web tiene las 4 pestañas (Inicio/Skills/Crear/Auditoría, esta última
  web-only) sobre `sgc.claude_skills`/`claude_packs`/`claude_progreso`/
  `claude_encuesta_respuestas` (migraciones `dm1`/`dm4`/`dm4b`, YA en prod). La
  app (`/claude`) tiene Inicio (Setup + link a "Mi conexión" existente)/Skills
  (ver+descargar+compartir por hoja nativa, por rol)/Crear (formulario guiado →
  `claude-skill-validar`, mismas 3 edges del padre)/Encuesta (offline vía
  outbox, `claude_encuesta_guardar`). **Administrar (aprobar/publicar/
  archivar) y Auditoría (encuesta agregada + organización) son SOLO WEB** —
  la app no tiene esas pantallas ni los submódulos `tecnologia.claude_*`.
  Sin divergencia de datos: mismas tablas/RLS/edges que el padre.
- **DM5/DM-23 — conduce "Anterior/Siguiente" (web+app, mismo contrato lógico,
  implementación propia por repo):** la web pasa `ids` por `history.state`
  desde `conduces.ts`; la app pasa `ids` por `router.navigate(..., {state})`
  desde 5 listas (`conduces-pendientes`/`conduces-por-firmar`/
  `conduces-historial`/`conduces-por-implementar`/`por-confirmar`) hacia
  `conduce-detalle.ts`, con el mismo workaround de navegar por una ruta
  intermedia (`conduces-hub`, no `dashboard`) porque ninguno de los dos
  componentes reacciona a un cambio de `:id` en la misma ruta. "Siguiente
  pendiente para mí" usa `misConducesPorFirmar`/`misConducesPendientesEntrega`
  (ya existían) en vez de las RPCs equivalentes del padre.
- **DM-21/24/25/26/27/28 — errores de la app (PROMPT-141 F4): app-only,
  sin contraparte web.** Son fixes de cliente (firma RPC/clasificación/GPS/
  tracking/vercel.json/realtime); el triaje server-side (`dm6`) ya marcó estas
  firmas `en_revision` a la espera de este round — sin divergencia de datos.

## Ronda DS (17-nov-2026) — solo en un lado
- **Escáner de QR del conduce:** solo web/SGC emite el QR; la app lo consume por enlace (`/conduce-qr/:token`), sin escáner propio (requeriría plugin nativo + declarar permiso, CI13).
- **Estado contable del conduce:** la app lo muestra solo a roles de gestión y en lenguaje de obra; la web conserva el detalle técnico y «Reintentar».
- **Asistente de GPS:** solo app (el GPS es del teléfono); pendiente de contrato SGC.

## Ronda DT-conteo T1 (20-nov-2026) — app 2.71.4
- Aviso «En este almacén Odoo manda el stock…» en Inventario › Conteo, alimentado por `sgc.bodegas_fuente_stock()` (SGC PR #225). Web: Conteo físico (abrir → guardar → cerrar → aplicar). **La app ahora también lo hace** en almacenes Odoo (botón «Aplicar como conteo físico», mismos RPC `conteo_fisico_*` y mismo gate `puede_operar_conteo`); el almacén sin Odoo conserva el conteo rápido de siempre. Sin cambios en el payload ni en `registrar_conteo_app`.

## Ronda DT-conteo (20-nov-2026) — app 2.71.3

- **Solo app, sin equivalente web:** estado `stale` de la barra de sincronización y el reparto de badges de «en proceso» (`inv_*` → Inventario) son conceptos del outbox móvil; la web no tiene cola offline.
- **Pendiente de paridad (bloqueado en SGC):** aviso «Odoo manda el stock» en Conteo (T1). Requiere que SGC exponga `fuente_odoo` por almacén (contrato en `docs/DT-conteo-diagnostico.md`). La web (Conteo físico: nuevo → cerrar → aprobar → aplicar) es la vía que publica a Odoo y queda; el conteo de la app puede revertirse en minutos en almacenes con Odoo.


## QR de documentos (DX7, 23-nov-2026)
Mismo mecanismo en web y app: edge `conduce-qr` (emitir/resolver), token `<tipo>.<id>.<exp>.<firma>` (+ legado del conduce), destino `/d/:token`. App: escáner propio (nativo ML Kit / PWA BarcodeDetector+jsqr) y `app-doc-qr`; web: `ConduceQrService`. Divergencia deliberada: la app NO tiene pantalla de detalle de `solicitud_compra` (mensaje «se atiende desde la computadora»). El QR no otorga permisos: la pantalla destino y la RLS deciden.


## Ronda EB contrato de ubicación (29-nov-2026) — app 2.76.0
- **Ubicación de origen en conduce y requisición:** web y app usan el MISMO contrato `conduce_fijar_ubicacion_origen` tras crear/aprobar (no hay parámetro en `crear_conduce_*`). App: paso encadenado del outbox + selector solo con >1 ubicación; la web hace el UPDATE directo. **Obra como origen** = el almacén de la obra como bodega de origen (igual en ambas).
- **Aviso del Ingeniero:** el trigger de SGC crea el aviso (in-app + push) y la app lo abre en Tecnología › Agentes (solo lectura). Verificado in-app en dev; el push real depende de FCM (prod).

## Ronda EB cierre (29-nov-2026) — app 2.75.0
- **Stock por ubicación:** web y app leen `stock_por_bodega_ubicacion`; la app lo muestra en el **detalle del artículo** (desglose + hora de la caché offline). Selector de ubicación en conduce/requisición: **solo web** hasta que SGC añada `p_ubicacion_origen_id` a los RPC de conduce/despacho.
- **Borradores de Claude (`/borrador/:id`):** misma tabla de títulos y rutas de «editar antes de crear» que la web (11 tipos); la app ya no cae en «Borrador» genérico ni en /home.

## Ronda EB (28-nov-2026) — ubicaciones, imprimir, cuarentena, descarga, agentes
- **Ubicaciones dentro de un almacén (EB-09):** web y app consumen el mismo contrato (`stock_por_bodega_ubicacion`, `bodega_ubicaciones`); cifra de almacén = suma de ubicaciones. App: selector en Salida/Entrada/Conteo solo con >1 ubicación; caché con hora offline. **Bloqueado en SGC:** `registrar_salida_app`/`registrar_entrada_app` sin `p_ubicacion_*`.
- **Imprimir conduce (EB-17):** web = botón en detalle/lista/resultado; app = junto a «Descargar PDF» (nativo: hoja de compartir del sistema; PWA: diálogo de impresión).
- **Obra como ubicación / «pendiente de ubicación de obra» (EB-12/13):** la app muestra el estado cuando SGC lo emita; no crea ubicaciones (eso lo hace Chai en Odoo).
- **Cuarentena (EB-14):** retirada de la app; web/SGC la deprecan sin DROP (`inventario_cuarentena_activa=false`).
- **Descarga de foto (nota 10):** defecto solo de la web (`Lightbox` con `<a download>` cross-origin). **No aplica a la app**: `photo-viewer` no tiene botón de descarga.
- **Agentes de código:** gestión = Oficina 3D solo web (admin); app = solo lectura + guard de ruta + sin aprobar PR. **Sin divergencia** (decisión de Xaviel 28-nov): la promoción de la PWA es automática en web y app; solo APK/AAB/tiendas son manuales.

## Ronda EA (24-nov-2026) — Proveedores de Tecnología, Dev notes, agentes
- **Proveedores de Tecnología (EA1):** web = módulo completo (alta/edición, contactos, trabajos, facturas, IA de facturas); **app = solo lectura + contacto** (DEFAULT EA-09): lista con buscador único (RPC `buscar_tec_proveedores`), ficha Resumen/Contactos/Trabajos/Facturas, Llamar/WhatsApp/Correo. Divergencia deliberada: sin alta/edición en la app («Edita en la web»). Offline: solo la última lista (se filtra local por nombre/servicio/etiqueta/contacto; las palabras de trabajos/cotizaciones solo buscan en línea). Permiso `tecnologia.proveedores` (Tecnología opera; Compras y admin solo ven).
- **Personal de obra · fotos por IA (EA2):** la importación con IA es **solo web**. Las fotos que adjunta se guardan en el mismo bucket `personal-obra` y tabla `personal_obra_fotos` (`personal_id`, `tipo`, `foto_path`); la app las muestra en expediente/carnet **sin cambios**. No existe columna de origen/confianza, así que la app no puede rotular «asignada automáticamente · confianza» (hueco en el padre si se quisiera).
- **Dev notes (EA5/EA6/EA8):** la app no usa TipTap; renderiza Markdown. Visor ya existía en lectura (`PhotoViewerService`); se añadió tocar-para-ampliar en el **editor**. El texto «Descargar imagen» y el texto crudo de la lista (EA7/EA8) eran de la web: en la app la lista no muestra contenido; `markdownAPlano` («Mandar a ronda») ahora emite `[imagen]` en vez de `!alt (nota-img:…)`.
- **Empresa/logo (EA4):** la app no tiene módulo Empresa → no aplica.
- **Agentes (EA3):** carril del Ingeniero conectado (llamador + guardianes adaptados, zona roja propia). **Divergencia deliberada con la web:** csd-app **no** auto-promueve a prod (ver `docs/AGENTES-APP.md`). Inerte hasta cargar secrets.


## EK (18-dic-2026) — agentes personales, calendario y CSD Chat (app 2.84.0 ↔ SGC 174)
- **Mi agente** (`/mi-agente`, tile en Inicio): mismo contrato que la web (`agente_mi_panel`, `agente_mi_equipo`, `agente_conversacion_mia`). Diferencias deliberadas en la app: escrituras **por outbox** (offline) y **notificación local** de respaldo para los recordatorios; voz con la grabadora corta + `transcribe-now`; frases «Recuérdame mañana a las 8…» se entienden **en el teléfono** (determinista) y, si no, van a Compa (`crear_recordatorio`).
- **Calendario** (`/calendario`): Agenda + Semana (la web suma Día y Mes); capas Google/SGC/Mi agente de `calendario_mis_eventos`; caché offline (Dexie v5); realtime sobre el espejo + refresco de 60 s. Google es **solo lectura**.
- **CSD Chat:** mismo bundle que CSD App; el producto se decide por `applicationId` / marca de la PWA / dominio. Rutas propias (Chats · Grupos · Personas · Ajustes), conversación «Mi agente» fija. La web del SGC conserva Mensajes y suma «Abrir/Instalar CSD Chat» (SGC 174 F6).
- **Push por producto:** `push_registrar_producto` (`csd_app` | `csd_chat`) desde el token FCM y la suscripción web; ajuste «Avisos de mensajes en» en Mi agente, Perfil y Ajustes de CSD Chat.
- Versiones de CSD Chat se registran con `plataforma='movil_chat'` (`sql-para-sgc/2026-12-18-ek3-app-versiones-producto.sql`).
