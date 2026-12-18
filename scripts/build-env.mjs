// build-env.mjs — BU1 F1 (hijo) — elige la configuración de build por entorno y
// construye la PWA. Copiado del padre (misma resolución de entorno); adaptado a la
// app: no registra versión web (la app registra por release-apk / autoRegistrar).
//
//   Vercel:  VERCEL_ENV=production → prod ;  preview → dev
//   Local:   SGC_ENV=dev|prod   o   --env dev|prod
//
// Copia environment.<target>.ts → environment.ts (para que la resolución de módulos
// funcione en CI sin .env.local — Vercel no tiene .env.local) y corre
// `ng build --configuration <dev|production>`.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { writeCanalGenerated } from './lib/canal.mjs';

// BU1 F1.1/F1.2 — la PWA dev tiene IDENTIDAD propia para que iPhone instale DOS
// PWAs (prod y dev) sin pisarse: distinto `name`/título/favicon/iconos. El dominio
// distinto (app-dev.) ya la hace otra app; esto lo hace obvio a la vista. Se parchea
// el dist tras el build (los archivos versionados quedan intactos = los de prod).
function patchDistForDev() {
  const DIST = 'dist/csd-app/browser';
  // manifest
  const mf = `${DIST}/manifest.webmanifest`;
  if (existsSync(mf)) {
    const m = JSON.parse(readFileSync(mf, 'utf8'));
    m.name = 'CSD App DEV — Constructora SD';
    m.short_name = 'CSD App DEV';
    m.theme_color = '#f97316';
    m.background_color = '#f97316';
    if (Array.isArray(m.icons)) m.icons = m.icons.map((i) => ({ ...i, src: i.src.replace('icons/', 'icons-dev/') }));
    writeFileSync(mf, JSON.stringify(m, null, 2), 'utf8');
    console.log('▶ dev: manifest → "CSD App DEV" (icons-dev)');
  }
  // index.html + index.csr.html
  for (const f of ['index.html', 'index.csr.html']) {
    const p = `${DIST}/${f}`;
    if (!existsSync(p)) continue;
    let html = readFileSync(p, 'utf8');
    html = html
      .replace(/<title>CSD App<\/title>/, '<title>[DEV] CSD App</title>')
      .replace(/content="CSD App"/g, 'content="CSD App DEV"')
      .replace(/href="favicon\.png"/g, 'href="favicon-dev.png"')
      .replace(/href="icons\/icon-192x192\.png"/g, 'href="icons-dev/icon-192x192.png"')
      .replace(/content="#1e3a5f"/g, 'content="#f97316"');
    writeFileSync(p, html, 'utf8');
  }
  console.log('▶ dev: index → título [DEV] + favicon/iconos dev');
}

// EK3 — PWA «CSD Chat»: mismo bundle, otra identidad. Se activa con --producto chat o CSD_PRODUCTO=chat
// (variable del proyecto de Vercel `chat`/`chat-dev`). Parchea el dist (igual que dev) ANTES de
// re-hashear ngsw: manifest propio, íconos propios, título y la marca que lee core/producto.ts.
function patchDistForChat(esDev) {
  const DIST = 'dist/csd-app/browser';
  const icons = esDev ? 'icons-chat-dev' : 'icons-chat';
  const nombre = esDev ? 'CSD Chat DEV' : 'CSD Chat';
  const mf = `${DIST}/manifest.webmanifest`;
  if (existsSync(mf)) {
    const m = JSON.parse(readFileSync(mf, 'utf8'));
    m.name = `${nombre} — Constructora SD`;
    m.short_name = nombre;
    m.description = 'Mensajes de Constructora SD: chats, grupos y tu agente, en una app aparte.';
    m.start_url = '/';
    m.scope = '/';
    m.display = 'standalone';
    m.theme_color = '#0f1f33';
    m.background_color = '#0f1f33';
    if (Array.isArray(m.icons)) m.icons = m.icons.map((i) => ({ ...i, src: i.src.replace('icons/', `${icons}/`) }));
    writeFileSync(mf, JSON.stringify(m, null, 2), 'utf8');
  }
  for (const f of ['index.html', 'index.csr.html']) {
    const p = `${DIST}/${f}`;
    if (!existsSync(p)) continue;
    let html = readFileSync(p, 'utf8');
    html = html
      .replace(/<title>[^<]*<\/title>/,`<title>${esDev ? '[DEV] ' : ''}CSD Chat</title>`)
      .replace(/content="CSD App( DEV)?"/g, `content="${nombre}"`)
      .replace(/href="icons(?:-dev)?\/icon-192x192\.png"/g, `href="${icons}/icon-192x192.png"`)
      .replace(/href="favicon(?:-dev)?\.png"/g, `href="${icons}/icon-72x72.png"`)
      .replace(/content="#(?:1e3a5f|f97316)"/g, 'content="#0f1f33"')
      .replace('<head>', "<head><script>window.__CSD_PRODUCTO='chat';</script>");
    writeFileSync(p, html, 'utf8');
  }
  console.log(`▶ chat: manifest/index → "${nombre}" (${icons}) + marca __CSD_PRODUCTO`);
}

const argEnv = (() => { const i = process.argv.indexOf('--env'); return i !== -1 ? process.argv[i + 1] : null; })();
const vercel = process.env.VERCEL_ENV; // 'production' | 'preview' | 'development'
const sgc = process.env.SGC_ENV;       // override local
let target = 'prod';
if (argEnv === 'dev' || argEnv === 'prod') target = argEnv;
else if (sgc === 'dev' || sgc === 'prod') target = sgc;
else if (vercel === 'preview') target = 'dev';
else if (vercel === 'production') target = 'prod';

const src = `src/environments/environment.${target}.ts`;
if (!existsSync(src)) { console.error(`no existe ${src}`); process.exit(1); }
copyFileSync(src, 'src/environments/environment.ts');

// CI7/CL4 — canal de distribución. Default 'pwa' (Vercel/serve). Los builds nativos
// lo pasan: build-apk→apk, aab→play, iOS→appstore. YA NO se parchea environment.ts
// (el fileReplacements lo pisaba con environment.prod.ts → todo APK salía 'pwa').
// Ahora se escribe canal.generated.ts, que NO está en fileReplacements y por eso
// sobrevive al build. Se escribe DESPUÉS del prebuild (que lo deja en 'pwa') y ANTES
// de ng build, para que el canal real sea el que entra al bundle.
const argCanal = (() => { const i = process.argv.indexOf('--canal'); return i !== -1 ? process.argv[i + 1] : null; })();
const config = target === 'dev' ? 'dev' : 'production';
console.log(`▶ build ${target} (ng build --configuration ${config})`);
// Vercel llama a este script como buildCommand (salta el ciclo npm de prebuild),
// así que corremos aquí los guards (prebuild) → build.
execSync('npm run prebuild', { stdio: 'inherit' });
const canal = writeCanalGenerated(argCanal); // normaliza; default 'pwa'
console.log(`▶ canal = ${canal} (canal.generated.ts)`);
execSync(`npx ng build --configuration ${config}`, { stdio: 'inherit' });
const producto = (() => { const i = process.argv.indexOf('--producto'); return i !== -1 ? process.argv[i + 1] : process.env.CSD_PRODUCTO; })();
if (target === 'dev') patchDistForDev();
if (producto === 'chat') patchDistForChat(target === 'dev');
// PWA iPhone: el service worker debe instalar de forma atómica los chunks que main-*.js importa al arrancar
// (si no, el primer arranque tras cada deploy cae en la pantalla de rescate y hay que pulsar «Reparar»).
// Va DESPUÉS de patchDistForDev: también re-hashea lo que ese parche editó.
execSync('node scripts/ngsw-precache-inicial.mjs', { stdio: 'inherit' });
// EG12 — conservar los chunks de la versión publicada antes (clientes con el main viejo no caen en 404).
// Va DESPUÉS de ngsw-precache-inicial: lo retenido NO entra a ngsw.json (el SW nuevo no lo conoce).
execSync(`node scripts/retener-chunks-previos.mjs --env ${target}`, { stdio: 'inherit' });
// EA — source maps ocultos: salen de dist (nunca se despliegan) y van a un bucket privado.
execSync(`node scripts/sourcemaps.mjs retirar --env ${target} --canal ${canal}`, { stdio: 'inherit' });
