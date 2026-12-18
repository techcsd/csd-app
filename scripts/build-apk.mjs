/**
 * BU1 F2 — build firmado del APK POR ENTORNO. `--env` es OBLIGATORIO (regla 18:
 * prod nunca es el destino por defecto).
 *
 *   npm run apk -- --env dev      → app-dev-release.apk  (com.constructorasd.csdapp.dev, "CSD App DEV")
 *   npm run apk -- --env prod     → app-prod-release.apk (com.constructorasd.csdapp)
 *   + `--producto chat` (EK3) → CSD Chat (com.constructorasd.csdchat[.dev]) → dist-store/csd-chat-<ver>-<env>.apk
 *     (default `--producto csd` = comportamiento de siempre). Task: assemble<Csd|Chat><Env>ApkRelease.
 *
 * Cadena: build-env.mjs --env <env> (environment + guards + ng build [+ patch dev])
 *   → cap sync android (SGC_ENV fija el appId/nombre) → gradlew assemble<Env>Release
 *   → imprime la ruta del APK + su certificado → registra la versión en el
 *   app_versiones del ENTORNO (--register-only, Y1). NO sube al bucket (eso es apk:publish).
 *
 * Requiere (ver scripts/build-apk.md): JAVA_HOME (Android Studio JBR/JDK 21) y
 * ANDROID_HOME (auto-detectados si no están).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolverEnv } from './lib/entorno.mjs';
import { writeCanalGenerated, verificarCanalEnZip } from './lib/canal.mjs';
import { verificarGoogleServicesProd } from './lib/google-services-guard.mjs';
import { resolverProducto, infoProducto } from './lib/producto.mjs';
import { mkdirSync, copyFileSync } from 'node:fs';

const isWin = process.platform === 'win32';
const env = await resolverEnv(process.argv.slice(2));
const ENV = env.entorno;                 // 'dev' | 'prod'
const CAP = ENV[0].toUpperCase() + ENV.slice(1); // 'Dev' | 'Prod'
// EK3 — producto Android: csd (default, comportamiento de siempre) | chat (CSD Chat).
const PRODUCTO = resolverProducto(process.argv.slice(2));

// DJ1 — falla ANTES de gastar minutos en un build de prod que va a crashear.
// EK3: el guard es del producto csd; chat compila SIN push si falta su cliente Firebase.
if (PRODUCTO === 'csd') verificarGoogleServicesProd(ENV);
else console.log('ℹ️  Producto chat: sin guard DJ1 (compila SIN push si falta el cliente Firebase com.constructorasd.csdchat[.dev]).');

function firstExisting(paths) {
  return paths.find((p) => p && existsSync(p));
}

const JAVA_HOME =
  process.env.JAVA_HOME ||
  firstExisting(['C:/Program Files/Android/Android Studio/jbr', 'C:/Program Files/Android/Android Studio1/jbr']);
const ANDROID_HOME =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  firstExisting([
    `${process.env.LOCALAPPDATA || ''}/Android/Sdk`,
    `${process.env.HOME || process.env.USERPROFILE || ''}/AppData/Local/Android/Sdk`,
  ]);
if (!JAVA_HOME) { console.error('✗ JAVA_HOME not set and Android Studio JBR not found. See scripts/build-apk.md.'); process.exit(1); }
if (!ANDROID_HOME) { console.error('✗ ANDROID_HOME not set and Android SDK not found. See scripts/build-apk.md.'); process.exit(1); }

// SGC_ENV fija el entorno para capacitor.config.ts (appId/nombre) y build-env.mjs.
const procEnv = { ...process.env, JAVA_HOME, ANDROID_HOME, ANDROID_SDK_ROOT: ANDROID_HOME, SGC_ENV: ENV, SGC_PRODUCTO: PRODUCTO };

function run(cmd, args, opts = {}) {
  console.log(`\n▶ ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, { stdio: 'inherit', env: procEnv, shell: isWin, ...opts });
  if (res.status !== 0) { console.error(`✗ command failed (${res.status}): ${cmd} ${args.join(' ')}`); process.exit(res.status || 1); }
}

// CI7/CL4 — build-apk SIEMPRE usa el canal `apk` (auto-actualización por descarga de
// APK, para teléfonos sin Google Play). El AAB para Play lo hace `npm run aab`.
// Escribimos canal.generated.ts='apk' ANTES del build; build-env lo reafirma tras su
// prebuild (quien lo escribe en el bundle es build-env, justo antes de ng build).
writeCanalGenerated('apk');
// environment + guards + ng build (+ patch dev del dist). build-env corre el prebuild.
run('node', ['scripts/build-env.mjs', '--env', ENV, '--canal', 'apk']);
run('npx', ['cap', 'sync', 'android']);

// Versión esperada (fuente única: environment.prod.ts) para el candado de build.
const VERSION = (() => {
  const m = readFileSync('src/environments/environment.prod.ts', 'utf8').match(/version:\s*'([^']+)'/);
  if (!m) { console.error('✗ no pude leer la versión de environment.prod.ts'); process.exit(1); }
  return m[1];
})();

// cmd.exe no busca en el cwd — prefijo .\ para el launcher batch en android/.
// Con la 2ª dimensión `canal`, la task es assemble<Entorno>Apk Release (p. ej.
// assembleProdApkRelease) y el flavor fusionado es `<env>Apk`.
const gradlew = isWin ? '.\\gradlew.bat' : './gradlew';
// EK3 — con la 1ª dimensión `producto` la task es assemble<Producto><Entorno>ApkRelease
// (assembleCsdProdApkRelease / assembleChatDevApkRelease).
const P = infoProducto(PRODUCTO, ENV, VERSION);
run(gradlew, [P.taskApk, '--no-daemon'], { cwd: 'android' });

const apk = P.apkPath;
if (!existsSync(apk)) { console.error(`✗ no se encontró el APK esperado: ${apk}`); process.exit(1); }
console.log(`\n✓ Signed APK (${PRODUCTO} ${ENV}, canal apk, ${P.applicationId}): ${apk}`);
if (P.apkSalidaLocal) {
  mkdirSync('dist-store', { recursive: true });
  copyFileSync(apk, P.apkSalidaLocal);
  console.log(`✓ copia con nombre de producto: ${P.apkSalidaLocal}`);
}

// Imprime el certificado de firma (misma keystore que prod para instalar/actualizar).
const apksigner = firstExisting(['36.0.0', '35.0.0', '34.0.0'].map((v) => `${ANDROID_HOME}/build-tools/${v}/apksigner.bat`));
if (apksigner) run(apksigner, ['verify', '--print-certs', apk]);
else console.log('(apksigner not auto-found; verify manually per scripts/build-apk.md)');

// CL4 — CANDADO: abre el APK y verifica que el bundle traiga canal:"apk" + la versión
// esperada. Si no (p. ej. salió 'pwa'), ABORTA: un APK 'pwa' deja al updater solo
// recargando en vez de instalar.
try {
  await verificarCanalEnZip(apk, 'apk', VERSION);
  console.log(`✓ candado: el APK trae canal:"apk" + version:"${VERSION}".`);
} catch (e) {
  console.error('\n' + (e instanceof Error ? e.message : String(e)));
  process.exit(1);
}

// Y1 — registrar SIEMPRE la versión al generar el APK, en el app_versiones del
// ENTORNO. --register-only no sube nada ni toca publicada/minima. Falla (exit 1) si
// no pudo registrar → ninguna versión se escapa del historial.
// --yes: la confirmación de prod ya se dio al inicio de build-apk (resolverEnv);
// no re-preguntar en el registro interno.
run('node', ['scripts/release-apk.mjs', '--env', ENV, '--producto', PRODUCTO, '--register-only', '--yes']);

console.log(`\nNext (opcional): npm run apk:publish -- --env ${ENV}${PRODUCTO === 'chat' ? ' --producto chat' : ''}   # sube el APK al bucket del entorno`);
