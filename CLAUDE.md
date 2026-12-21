# CSD App — App móvil de campo de Constructora SD

Field companion app for the SGC ERP. Android APK (direct install) + installable PWA for iPhone, one Angular 21 + Capacitor codebase. **UI language: Spanish (RD).** Built solo by Xavier (Tecnología) with Claude Code. Full project docs: `C:\Users\xavie\Desktop\X Dev\Projects documentations\CSD App Documentation\md\`.

## Stack
Angular 21 (standalone + signals, zoneless) · Capacitor 8 (Android + camera/filesystem/network/geolocation/preferences) · Dexie (IndexedDB, offline outbox) · signature_pad · Angular service worker (PWA) · **same Supabase project as SGC** (schema `sgc`, same users/roles/RLS). Vercel for the PWA (`app.sgcconstructorasd.com`).

## Commands
- Dev/PWA: `npm start` · Build: `npm run build` (must pass before "done" — SGC rule #4)
- Android: `npm run apk -- --env dev|prod` (build APK **canal apk** firmado + registra versión) → `npm run apk:publish -- --env <env>` (sube al bucket). Toolchain instalado: Android Studio JBR (JDK 21) en `C:\Program Files\Android\Android Studio\jbr` + SDK en `%LOCALAPPDATA%\Android\Sdk` (autodetectados por `scripts/build-apk.mjs`). Para abrir en el IDE: `npx cap sync android` → `npx cap open android`.
- **Google Play AAB (CI8):** `npm run aab -- --env dev|prod` → `bundle<Env>PlayRelease` firmado (MISMA llave) → `dist-store/csd-app-<ver>-play.aab` + resumen de permisos del manifest fusionado. **NO se sube** (lo sube 👤 Xaviel a Play Console). Registra versión igual que el APK (regla Y1).
- **Canales (CI7):** 2ª dimensión de flavor `canal` = `play` / `apk` (además de `entorno` prod/dev). Mismo `applicationId` + MISMA llave. `play` quita `REQUEST_INSTALL_PACKAGES`/`USE_FULL_SCREEN_INTENT`/`IGNORE_BATTERY` (src/play/AndroidManifest.xml) y el ApkInstaller (solo en src/apk/java). `environment.canal` ∈ `play|apk|appstore|pwa` lo fija el build (`build-env --canal`); `UpdaterService` actualiza por canal (Play In-App Updates / App Store / APK / recarga PWA). Pasos de tienda: `docs/TIENDAS*.md`.
- **iOS (CI9):** compila en la nube (`.github/workflows/ios-testflight.yml`, manual, Xcode 26 → fastlane → TestFlight). `ios/` NO se versiona (lo genera `cap add ios` en el runner). **Bloqueado en la cuenta Apple + secretos de Xaviel** — ver `docs/TIENDAS-IOS.md`.
- Secrets in `.env.local` (gitignored): Supabase URL, anon key, and admin keys.

## Paso 0 de toda ronda (DN-10, SGC — regla permanente, aplica a este repo también)
Antes de diagnosticar o tocar nada: `powershell -File C:\developer\tools\sync-todo.ps1` (fetch + ff-only de `main`/`dev` donde el árbol esté limpio + `graphify update .` en SGC y csd-app). Luego confirma que `Built from commit` en `graphify-out/GRAPH_REPORT.md` coincide con `git rev-parse --short HEAD`. El script nunca toca un árbol/worktree sucio (se detiene y avisa).

## Scripts de diagnóstico de una sola vez (DN-13)
No se commitean salvo que dejen un registro útil: nombre `YYYY-MM-DD-<id>-<tema>.mjs` + un encabezado de 3 líneas (qué investigó, qué encontró, por qué queda). Los que no cumplan eso van a `scripts/diagnosticos/_archivo-<ronda>/` o se descartan antes del PR; no se mezclan con `data-fixes/` ni migraciones.

## The one rule that shapes everything
This app is **not a mini-SGC** — it's a different experience over the *same data*. One button = one job; wizard one-question-per-screen; photo-first; huge targets (≥56px); works 100% offline. Users have low digital literacy, gloves, sun, bad signal. See UI/UX doc §1.

## Architecture
- `core/services` — supabase, auth, pin, local-store, user-context, session, network, camera, toast
- `core/guards` — authGuard → pinGuard → moduleGuard(modulo)
- `core/db/app-db.ts` — Dexie stores: catalogos, outbox, fotos_pendientes, borradores, mis_registros
- `core/sync` — `CatalogService` (read-through cache) + `SyncService` (outbox FIFO, photo→RPC, backoff, states). **Writes go through the outbox, never direct.**
- `shared/ui` — design system: big-button, option-button, counter, photo-slot, step-bar, big-confirm, signature-pad, sync-badge, pin-pad
- `pages` — auth (login/pin/reset/set-password), home (4 gated tiles), + module pages

## Offline-first contract (ADR-002)
Every capture: save to Dexie + enqueue in outbox with a **client UUID** (idempotency). SyncService uploads photos to Storage, then calls the SGC RPC, then marks ✅. Feature services `sync.register(tipo_op, handler)`. Append-only where possible; state transitions validated server-side.

## Hard rules (inherited from SGC — never skip)
1. **Interconnection**: field captures reuse SGC's existing RPCs so notifications/badges/KPIs fire exactly as from the web.
2. **Roles/módulos**: every button/route respects `sgc.roles.modulos` (bitacora/flota/inventario/compras). Same gate as SGC.
3. **DB integrity**: new objects need RLS + schema grants + sequence grants (recurring prod bug). Writes via `security definer` RPCs. RPCs must stay backward-compatible ≥2 versions (field apps update late — ADR/Deployment).
4. **Verify before done**: `npm run build` passes + flow tested offline AND online (airplane mode) + verified in SGC web.
5. **Keep SGC in sync**: if a feature here implies a web view (e.g. vehicle-responsibility history in Flota), build it there too.
6. **Migrations**: the DB is shared with SGC production — coordinate; never break the web.
7. **Datos y terceros (CI13)**: toda función que recoja un **dato nuevo** o use un **tercero nuevo** (API externa, procesador) DEBE actualizar `docs/TIENDAS-DATOS.md` (y avisar que `DATOS-Y-TERCEROS.md` del padre + la política + los formularios de Seguridad de datos / Privacidad de la app deben revisarse). Un dato/tercero sin declarar es un rechazo de tienda esperando.

## Roles / gating (app)
Los roles/módulos vienen de la BD (`usuarios_roles → roles(codigo, modulos, permisos)`); el gating es **data-driven** (`hasModulo`/`puedeVerSubmodulo`/`puedeOperarSubmodulo`) + unos predicados en `core/services/user-context.service.ts` que **espejan funciones del servidor** (nunca inventar la lista; copiarla del SGC):
- `esDesarrollador()` ↔ `sgc.es_rol_desarrollador()` = `admin | tecnologia | encargado_tecnologia | desarrollador`. Gate de 🩺 Código, detalle técnico de errores y **Dev notes** (la RLS de `notas.ambito='dev'` es esta, NO es_tecnologia).
- `esTecnologia()` ↔ `sgc.es_tecnologia()` = `admin | tecnologia | gerencia | direccion | desarrollador`. **Es POR ROL, NO por módulo** (gotcha: tener el módulo `tecnologia` NO la hace verdadera). Gate de *Reportes de errores* + marcar versión.
- `esFlotaElevado()` ↔ `sgc.es_flota_elevado()` = `admin | direccion | gerencia | jefe_flota | logistica`.
- **Rol Developer** (`desarrollador`, id 35, `es_operativo=false`): `modulos=['tecnologia']` + `ver` granular en submódulos operativos (flota.*, inventario.*, compras.*, proyectos.*, bitacora.ver_todas). Ve Tecnología/Sistema (Dev notes, versiones, errores) y lee lo operativo para depurar; **NO** escribe datos de obra (regla 4: los botones de captura no se pintan — sin módulo `flota` no ve Transporte/Registrar combustible; "Nueva requisición"/FAB de personal gatean por `operar`, que no tiene). QA: `qa-desarrollador@dev.constructorasd.local` (dev) / `qa_desarrollador@constructorasd.com` (prod). Backend: SGC `sql/2026-09-23-bx1-rol-desarrollador.sql` + `bx1b` (es_tecnologia), ambos en dev+prod.

## Regla 18 — dev → prod (BU1, no negociable)
**Nada llega a producción sin haber vivido y probado en dev primero — y los scripts lo hacen cumplir.** Hay **dos entornos**: `prod` (proyecto Supabase `jeeqhgccqefbqilntcpu`, web `sgcconstructorasd.com`, PWA `app.sgcconstructorasd.com`) y `dev` (`sgc-dev` = `fzfrnrvndzrjwyvdpkgg`, web `dev.sgcconstructorasd.com`, PWA `app-dev.sgcconstructorasd.com`, datos anonimizados). Refs/URLs/keys de ambos en `.env.local` (`SUPABASE_{URL,ANON_KEY,SERVICE_ROLE_KEY,PROJECT_REF}_{DEV,PROD}`). Publicar en **dev** NO está gateado; **release a prod solo con OK de Xaviel**. Ver `docs/ENTORNOS.md`.
- **Ningún script del hijo tiene prod como destino por defecto**: `build-apk.mjs`/`release-apk.mjs` exigen `--env dev|prod` (vía `scripts/lib/entorno.mjs`); `--env prod` pide confirmación (o `--yes`). `release-apk --env prod` consulta el `app_versiones` de **dev** y **rechaza** si esa versión no salió antes en dev (excepción explícita: `--force-prod --motivo "…"`).
- **Local**: `npm run env:dev` genera `environment.ts` (gitignored) apuntando a dev; `npm start` corre solo si hay proyecto configurado (si no, pantalla "Sin proyecto configurado"). Nunca hardcodear el ref de prod (guard `verify-sin-ref-hardcodeado.mjs` en prebuild).
- **Flavor Android**: `dev` instala junto a prod (`com.constructorasd.csdapp.dev`, "CSD App DEV", icono con banda DEV). La PWA dev es otra app instalable (`app-dev.`, título `[DEV]`, favicon naranja). Cinta **"Staging (dev)"** en el shell (CP5 — dev ES el staging, no un tercer entorno) + "Acerca de" muestra el entorno.

## CP5 — `release-check.mjs` (gate antes de prod)
Gemelo del `release-check.mjs` del padre, adaptado: el hijo no aplica sus propias migraciones (no hay ledger/evals de Compa que auditar aquí), así que cierra específicamente lo que regla 18 por sí sola no garantizaba — que alguien probó de verdad la actualización in-app desde la versión anterior en un teléfono real (CL4), con registro humano. `node scripts/release-check.mjs --version X.Y.Z` corre 4 checks (dev respiró ≥24h u OK explícito; `qa/release-X.Y.Z.md` no-stub con "Versión de origen:"; los 3 sitios de versión alineados; `npm run build` + `npm run test:canal` verdes) y sale 1 si algo falla. **`npm run apk:publish -- --env prod` ya lo corre solo** (gate automático, igual que la regla 18) — no hace falta invocarlo a mano salvo para depurar. Formato del registro en `qa/README.md`.

## Flujo obligatorio (dev → prod)
1. Trabaja en `feature/*` (desde `dev`).
2. `npm run apk -- --env dev` → `npm run apk:publish -- --env dev`; merge `feature/*` → **`dev`** → Vercel construye `app-dev.` Avisa: *"está en app-dev., versión X / APK dev vX"*.
3. **Xaviel prueba en dev** (actualización in-app desde la versión anterior en un teléfono real — anota el resultado en `qa/release-X.Y.Z.md`, CP5/CL4). Con **OK**: PR **`dev → main`** (usa la plantilla; la Action `pr-main` verifica build + regla 18) → merge → `npm run apk -- --env prod` → `npm run apk:publish -- --env prod` (pasa porque ya salió en dev y porque `release-check.mjs` sale verde) → Vercel construye `app.`.
4. `main` protegida (PR obligatorio); Xaviel puede saltarla.
- **HANDOFF**: cada sesión cierra con un bloque **"En dev / En prod"** (qué quedó en cada entorno).

## Sesiones en paralelo (CQ6 — no negociable)
**Una sesión de Claude Code = un worktree.** Nunca dos sesiones trabajando sobre el mismo
directorio `dev2\csd-app` a la vez — pasó dos veces seguidas (rondas CP y CQ, 16-oct) y
costó un `git checkout` chocado, un `CAMBIOS_CURADOS` pisado y un changelog incompleto.
- **Al empezar cualquier sesión:** `git status` + `git worktree list` ANTES de tocar nada.
  Si hay cambios sin commitear que no son tuyos (de otra sesión activa o recién cerrada sin
  commitear), **para y avísale a Xaviel** — no los pises, no los descartes.
- **Trabajo de una ronda nueva:** `git worktree add ../csd-app-<ronda> feature/<ronda>`
  (desde `dev`), NO trabajar directo sobre `dev2\csd-app`. El worktree no copia
  `node_modules` (gitignored) ni `.env.local` — enlázalo por *junction*
  (`New-Item -ItemType Junction` en PowerShell, o `ln -s`/mklink) en vez de reinstalar, y
  copia `.env.local` a mano (es local, no se versiona).
- `CAMBIOS_CURADOS`/`TITULO` de `scripts/release-apk.mjs` se editan SOLO en el commit de
  cierre de la ronda (justo antes del bump de versión) — nunca a mitad de camino, para que
  no se pisen entre sesiones que corren a la vez.

## Regla 19 — nada escrito en prod fuera de archivos versionados (CD10, no negociable)
**Toda escritura en prod —migración DDL o corrección de datos— vive en un archivo versionado antes de aplicarse: `sql/` (SGC) / `sql-para-sgc/` (app) o `scripts/data-fixes/` con fecha, y en el ledger del padre. Nada desde el scratchpad.** El hijo no aplica nada: deja el SQL fechado en `sql-para-sgc/` y lo aplica el PADRE (regla 18/AU1). Ningún `.rpc()`/`.from().update()` de service_role fuera de un script versionado y revisable cuenta como "aplicado"; una escritura en prod sin archivo es un incidente (origen de CD3: la realineación del 29-08 se corrió sin dejar archivo). Los comentarios que citan `sql/*.sql` deben apuntar a archivos que existen.

## Regla de movimiento (CJ1-CJ4)
Todo "éxito" de la app (cada `toast.success`, fin de wizard, cola offline vaciada) vive en **`docs/MOVIMIENTO.md`** con su nivel (**grande** = conduce/ruta creados; **mediano** = recepción/requisición/combustible/"todo enviado"; **simple** = toast con check). No se añade movimiento que no esté en esa tabla. Todo es `transform`/`opacity`; reduce-motion (SO o ajuste "Animaciones: reducidas", `MotionService`) lo anula. Paridad con el `docs/MOVIMIENTO.md` de la web (mismo contrato `MotionService.celebrar(tipo, datos)`).

## Backend / migrations
El hijo (app) **ya no aplica DDL directo** (`apply-migration.mjs` está retirado). Los SQL del hijo se dejan en `sql-para-sgc/` y **los aplica el PADRE (SGC)** con su ledger y `--env dev|prod` (regla 11/AU1 + regla 18 + regla 19). Data API keys en `.env.local` (anon / service_role) son para acceso a filas desde la app, NO DDL. Toda migración: RLS + schema grants + sequence grants; RPCs backward-compatible ≥2 versiones.

## Versionado / historial (REGLA Y1 — no negociable)
**Cada actualización enviada (web o app móvil) DEBE registrarse en el historial de versiones (`sgc.app_versiones`), automáticamente y SIEMPRE con el mismo formato estructurado.** Formato estándar de una entrada: `version` (semver), `plataforma` (web|movil), `fecha`, `titulo` (corto, opcional) y `cambios[]` donde cada cambio = `{ t: nuevo|mejora|arreglo|seguridad, d: texto }`. La UI del historial pinta chips por tipo para ambas plataformas.
- **App**: `npm run apk -- --env dev|prod` (build) YA **registra la versión al generar el APK** en el `app_versiones` **del entorno** (llama a `release-apk.mjs --env <env> --register-only`), y `npm run apk:publish -- --env <env>` además sube el APK al bucket **del entorno**. Registran SIEMPRE vía `registrar_version(p_plataforma, p_version, p_notas, p_titulo, p_cambios)` con `cambios[]` estructurados (curados en `CAMBIOS_CURADOS`, o de los commits: feat→nuevo, fix→arreglo, perf/refactor→mejora, sec→seguridad). **Ambos FALLAN (exit 1) si no pudieron registrar.** `VERSION` se lee de `src/environments/environment.prod.ts` (fuente única); mantener alineado con `android/app/build.gradle`. Perfil/Ajustes muestra la versión **instalada** + entorno + aviso si hay una publicada más nueva.
- **Web**: el registro corre en cada deploy a `main` (hook de build/CI); el auto-registro al arrancar la app queda como red de seguridad (idempotente).
- Publicar/forzar mínima al usuario es un paso aparte del admin en SGC (flags `publicada`/`minima`); registrar en el historial NO publica.

## Regla Y2 — todo release deja los APK descargables y con acceso para todos (Xaviel, 21-dic-2026, no negociable)
**Cada actualización que sale (dev y prod) DEBE terminar con los DOS APK compilados y publicados — CSD App (`npm run apk` + `apk:publish`) y CSD Chat (`--producto chat`) — y con la versión nueva accesible para descargar por TODOS los usuarios, no solo por la actualización in-app.**
- Compilar ambos productos siempre, aunque el cambio parezca de uno solo; verificar que `csd-app-latest.apk` y `csd-chat-latest.apk` del bucket del entorno respondan HTTP 200 y que la versión publicada coincida.
- Acceso visible al usuario: el módulo **CSD App** del SGC web (padre) debe mostrar la versión vigente de CSD App y de CSD Chat con su enlace de descarga APK y el enlace de la PWA (Android: APK; iPhone/PC: PWA `app.`/`chat.`, «Compartir › Agregar a inicio»). Dentro de la app: Inicio y Mi perfil enlazan a CSD Chat (`core/utils/abrir-csd-chat.util.ts`) y `/instalar` ofrece el APK.
- Si el módulo del SGC aún no lista algo (p. ej. `movil_chat` sin el SQL `2026-12-18-ek3-app-versiones-producto.sql`), dejar el SQL/pedido fechado en `sql-para-sgc/` y avisar al padre; el cierre de la ronda NO se da por completo hasta que esté listado o quede registrado como pendiente del padre en HANDOFF.
- El bloque «En dev / En prod» del HANDOFF debe decir que ambos APK están publicados y con qué enlace se descargan.

## Status
M1 (Foundations) complete: scaffold, auth+PIN, offline engine, design system, Home gating, PWA. See HANDOFF.md.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
