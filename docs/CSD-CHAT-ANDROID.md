# CSD Chat — segundo producto Android (EK3)

"CSD Chat" es una app Android aparte (`com.constructorasd.csdchat`) construida desde **el mismo bundle web** y el mismo proyecto Gradle que CSD App. La web distingue el producto con `@capacitor/app` → `App.getInfo().id` (no se agregó ningún plugin nativo).

## Flavors (android/app/build.gradle)

Dimensiones, en este orden: `producto` (csd | chat) → `entorno` (prod | dev) → `canal` (play | apk).

| Producto/entorno | applicationId | Nombre | Iconos |
|---|---|---|---|
| csd prod | `com.constructorasd.csdapp` | CSD App | `src/main` (igual que siempre) |
| csd dev | `com.constructorasd.csdapp.dev` | CSD App DEV | `src/dev` (banda DEV) |
| chat prod | `com.constructorasd.csdchat` | CSD Chat | `src/chat` (burbuja naranja sobre navy) |
| chat dev | `com.constructorasd.csdchat.dev` | CSD Chat DEV | `src/chatDev` (burbuja + banda DEV) |

- `csd` no cambió: mismo applicationId, MISMA llave (`keystore.properties`), mismo `versionCode` (derivado de la versión), mismo sufijo `-dev`. `chat` usa la misma llave y la misma versión.
- Prioridad de source sets: la 1ª dimensión gana (`chat` > `dev` > `play`/`apk` > `main`). Por eso `src/chat/res/values/strings.xml` pisa `app_name`/`package_name`/`custom_url_scheme` del flavor `dev`, y `src/chatDev/res` pisa a `chat`. Gotcha: AGP no crea source sets para combinaciones parciales (`chatDev`), así que `build.gradle` enlaza `src/chatDev/res` a `chatDevApk` y `chatDevPlay` (`sourceSets {}`).
- `src/play` y `src/apk` (manifest y `ChannelInstaller`) siguen aplicando a ambos productos.
- Los iconos se regeneran con `node scripts/gen-icons-chat.mjs` (sharp, offline).

## Tasks de Gradle

```
assembleCsdProdApkRelease   assembleCsdDevApkRelease   bundleCsdProdPlayRelease   bundleCsdDevPlayRelease
assembleChatProdApkRelease  assembleChatDevApkRelease  bundleChatProdPlayRelease  bundleChatDevPlayRelease
assemble{Csd|Chat}{Prod|Dev}Apk{Debug|Release}   # variantes debug para compilar sin firmar
```

Salida: `android/app/build/outputs/apk/<producto><Env>Apk/release/app-<producto>-<env>-apk-release.apk` (p. ej. `csdProdApk/release/app-csd-prod-apk-release.apk`). OJO: la ruta/nombre interno de Gradle de csd cambió (antes `prodApk/release/app-prod-apk-release.apk`); los scripts ya lo manejan y el nombre PUBLICADO de csd no cambia (`csd-app-<ver>.apk`).

## Scripts (`--producto csd|chat`, default `csd`)

```
npm run apk -- --env dev --producto chat           # build + copia dist-store/csd-chat-<ver>-dev.apk + registra (plataforma movil_chat)
npm run apk:publish -- --env dev --producto chat   # sube csd-chat-<ver>-dev.apk, csd-chat-latest.apk y version-chat.json
npm run aab -- --env prod --producto chat          # AAB para Play: dist-store/csd-chat-<ver>-play.aab (NO se sube solo)
```

- `--env` sigue siendo obligatorio; `--env prod` mantiene confirmación, regla 18 (la versión debe existir antes en dev **del mismo producto**) y `release-check.mjs`.
- Chat NUNCA pisa los archivos de csd en el bucket: usa `version-chat.json`, `csd-chat-latest.apk` y `csd-chat-<ver>-<env>.apk`.
- `capacitor.config.ts` lee `SGC_PRODUCTO` (lo fija el script) para el appId/nombre de la config sincronizada; el applicationId real lo fija el flavor.
- El guard DJ1 (google-services de prod) aplica solo a `csd`.

## Registro de versiones (app_versiones)

Chat registra con `p_plataforma = 'movil_chat'` (csd sigue en `'movil'`, intacto). Eso requiere ampliar el CHECK de `plataforma` (y posiblemente `registrar_version`/`version_publicada` si validan una lista cerrada). Propuesta **no aplicada**: `sql-para-sgc/2026-12-18-ek3-app-versiones-producto.sql` (la aplica el PADRE, dev primero). Mientras no esté aplicada, `release-apk --producto chat` **degrada**: el APK se sube al bucket, pero avisa claramente que el historial/publicación quedaron pendientes y sale con código 0; re-correr tras aplicar el SQL. Sin registrar no hay versión "vigente" para chat.

## Firebase / push (paso de Xaviel)

Hoy `android/app/google-services.json` solo trae el cliente `com.constructorasd.csdapp`. Para que chat compile **no hace falta nada**: `build.gradle` detecta que no hay cliente `…csdchat` y NO aplica el plugin de google-services (APK sin push, con aviso en el log). Para tener push:

1. Firebase Console → proyecto actual → Agregar app Android: `com.constructorasd.csdchat` y otra `com.constructorasd.csdchat.dev` (SHA-1 de la misma keystore).
2. Descargar el `google-services.json` nuevo (contiene los 3-4 clientes) y reemplazar `android/app/google-services.json` (gitignored), o dejar `src/chat/google-services.json` / `src/chatDev/google-services.json` por flavor. El plugin lo toma solo.
3. Verificar que el backend de push (edge/FCM) envíe a los tokens del nuevo applicationId; los tokens de chat son otros.

## Play Console (paso de Xaviel)

1. Crear una app nueva en Play Console: "CSD Chat", paquete `com.constructorasd.csdchat` (no se puede cambiar después).
2. Play App Signing con la misma llave de subida (`csd-release.keystore`); subir `dist-store/csd-chat-<ver>-play.aab`.
3. Ficha, política de privacidad, Seguridad de datos y clasificación propias. Regla CI13: actualizar `docs/TIENDAS-DATOS.md` con lo que recoge chat (mensajes, adjuntos, voz, push) y avisar para revisar los formularios.

## Riesgos / pendientes detectados

- **Updater en la capa web**: `UpdaterService` lee `version.json` / `version_publicada('movil')`. Un APK de chat con ese flujo se ofrecería el APK de **csd**. Debe leer `version-chat.json` / plataforma `movil_chat` según `App.getInfo().id` (trabajo de `src/`, fuera de F4).
- Mismo bundle web = misma versión en ambos productos; un cambio en csd obliga a decidir si chat también sale.
- La ruta de salida interna de Gradle de csd cambió; cualquier script/CI externo que busque `outputs/apk/prodApk/...` debe actualizarse (en el repo no quedan referencias).
- Mezclar chat sin cliente Firebase y csd en UNA invocación de Gradle desactiva push de toda la corrida; los scripts siempre piden un producto a la vez.
- `cap sync` copia `capacitor.config.json` a `assets/` compartido por ambos productos; re-sincronizar al cambiar de producto (los scripts ya lo hacen).
- Historial web: `movil_chat` es una plataforma nueva para la UI de versiones (paridad con la web — regla 5).
- Verificado solo con builds **debug** (no se corrió `apk`/`aab`/`publish` ni se tocó Supabase).
