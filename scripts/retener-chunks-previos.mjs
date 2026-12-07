// scripts/retener-chunks-previos.mjs — EG12 F6.4: conservar los chunks de la versión anterior.
//
// Problema: cada deploy en Vercel reemplaza el sitio entero. Un cliente con el `main-*.js` viejo
// (pestaña abierta, PWA suspendida en iPhone) pide un `chunk-*.js` que ya no existe → el servidor
// responde el HTML de la SPA (404 disfrazado) → «chunk_perdido» → autoReparación → arranque en
// frío lento → pantalla de rescate.
//
// Solución: tras `ng build`, bajar del sitio YA publicado (su `ngsw.json` lista exactamente los
// archivos de ESA versión) los `chunk-*.js` / `main-*` / `polyfills-*` / `styles-*` que el build
// nuevo no trae y copiarlos al dist. Quedan servidos junto a los nuevos; el service worker NO los
// conoce (no se añaden a ngsw.json), así que no cuestan nada a los clientes nuevos.
//
// Retención: UNA generación (la versión publicada justo antes). Como el `ngsw.json` publicado
// solo lista los archivos propios de esa versión (no los retenidos), no se acumulan para siempre.
// Vercel no permite «conservar 7 días» por configuración (cada deploy es inmutable y el dominio
// sirve solo el último): esta es la mitigación posible; el paso 1 de `chunk_perdido` (recarga sin
// borrar cachés) y el paso 2 (reparar) cubren lo demás. Si el sitio no responde, no se rompe el build.
//
// Uso: node scripts/retener-chunks-previos.mjs --env dev|prod [--dist dist/csd-app/browser] [--dry]
// Override de la URL base: CHUNKS_PREVIOS_BASE=https://…
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n) => { const i = process.argv.indexOf(n); return i !== -1 ? process.argv[i + 1] : null; };
const env = arg('--env') === 'dev' ? 'dev' : 'prod';
const dist = join(ROOT, arg('--dist') ?? 'dist/csd-app/browser');
const dry = process.argv.includes('--dry');
const MAX_BYTES = 40 * 1024 * 1024;
const base = (process.env.CHUNKS_PREVIOS_BASE
  ?? (env === 'dev' ? 'https://app-dev.sgcconstructorasd.com' : 'https://app.sgcconstructorasd.com')).replace(/\/$/, '');

const RETENER = /^\/(chunk-[A-Za-z0-9_-]+\.js|main-[A-Za-z0-9_-]+\.js|polyfills-[A-Za-z0-9_-]+\.js|styles-[A-Za-z0-9_-]+\.css)$/;

async function conTimeout(url, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { signal: c.signal, headers: { 'cache-control': 'no-cache' } }); }
  finally { clearTimeout(t); }
}

async function main() {
  if (!existsSync(dist)) { console.log('retener-chunks: no hay dist — nada que hacer.'); return; }
  let ngsw;
  try {
    const r = await conTimeout(`${base}/ngsw.json?ts=${Date.now()}`, 15000);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    ngsw = await r.json();
  } catch (e) {
    console.log(`retener-chunks: no pude leer ${base}/ngsw.json (${e.message}) — se omite (best-effort).`);
    return;
  }
  const urls = new Set();
  for (const g of ngsw.assetGroups ?? []) for (const u of g.urls ?? []) if (RETENER.test(u)) urls.add(u);
  for (const u of Object.keys(ngsw.hashTable ?? {})) if (RETENER.test(u)) urls.add(u);
  const faltan = [...urls].filter((u) => !existsSync(join(dist, u.slice(1))));
  console.log(`retener-chunks: la versión publicada tiene ${urls.size} archivos; ${faltan.length} no están en el build nuevo.`);
  if (dry || !faltan.length) return;

  let bytes = 0, ok = 0, fallo = 0;
  const cola = [...faltan];
  async function worker() {
    while (cola.length) {
      const u = cola.pop();
      try {
        const r = await conTimeout(base + u, 20000);
        const tipo = r.headers.get('content-type') ?? '';
        // Si el servidor ya no lo tiene, devuelve el HTML de la SPA: no lo guardes como JS.
        if (!r.ok || /text\/html/i.test(tipo)) { fallo++; continue; }
        const buf = Buffer.from(await r.arrayBuffer());
        if (bytes + buf.length > MAX_BYTES) { fallo++; continue; }
        const dest = join(dist, u.slice(1));
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, buf);
        bytes += buf.length; ok++;
      } catch { fallo++; }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`✓ retener-chunks: ${ok} archivos de la versión anterior conservados (${(bytes / 1048576).toFixed(1)} MB)${fallo ? `; ${fallo} no disponibles` : ''}.`);
}

main().catch((e) => { console.log(`retener-chunks: error no fatal — ${e.message}`); });
