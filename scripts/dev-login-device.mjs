// 2026-12-15 · dev-login-device — login de QA en el teléfono conectado por ADB (solo DEV).
// Qué hace: asegura un usuario de prueba dedicado en sgc-dev (copia el rol de qa_<rol>), le
// pone una contraseña simple (solo minúsculas+dígitos, para que `adb input text` no la
// deforme) guardada en .env.local, comprueba que el teléfono ve a Supabase y teclea el login.
// Por qué existe: con QA_DEV_PASSWORD (mayúsculas/guion) el login por ADB falló y el
// teléfono además bloqueaba *.supabase.co por DNS; esto lo deja en un comando.
// Uso: node scripts/dev-login-device.mjs [--rol admin|desarrollador|...] [--limpiar] [--primera-vez] [--ir /ruta]
//   --ir /ruta     tras entrar, abre esa pantalla por enlace profundo (esquema <paquete>://ruta), p. ej. /proyectos/personal/pase-lista
//   --limpiar      pm clear (app + Dexie) antes de entrar; pide crear PIN (usa 1234)
//   --primera-vez  además pulsa las pantallas de onboarding (coordenadas de 1080x2400)
// NUNCA apunta a prod: lee SUPABASE_*_DEV y el paquete .dev.
import { execFileSync } from 'node:child_process';
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = resolve(raiz, '.env.local');
const env = {};
for (const l of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const rol = opt('--rol', 'admin');

const URL_ = env.SUPABASE_URL_DEV, SK = env.SUPABASE_SERVICE_ROLE_KEY_DEV, AK = env.SUPABASE_ANON_KEY_DEV;
if (!URL_ || !SK || !AK) throw new Error('Faltan SUPABASE_*_DEV en .env.local');
const email = `qa-device-${rol}@dev.constructorasd.local`;
const keyPw = `QA_DEVICE_PASSWORD_${rol.toUpperCase()}`;
let password = env[keyPw];
if (!password) {
  password = 'qa' + Math.random().toString(36).slice(2, 10) + String(Date.now()).slice(-6);
  appendFileSync(envPath, `\n${keyPw}=${password}\n`);
  console.log(`Contraseña de dispositivo generada y guardada en .env.local (${keyPw}).`);
}

const H = { apikey: SK, Authorization: `Bearer ${SK}`, 'Content-Type': 'application/json' };
const SG = { ...H, 'Accept-Profile': 'sgc', 'Content-Profile': 'sgc', Prefer: 'resolution=merge-duplicates,return=representation' };
const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };

async function asegurarUsuario() {
  const lista = (await j(await fetch(`${URL_}/auth/v1/admin/users?per_page=200`, { headers: H }))).users;
  const modelo = lista.find((u) => u.email === `qa_${rol}@constructorasd.com`);
  if (!modelo) throw new Error(`No existe el usuario modelo qa_${rol}@constructorasd.com en dev`);
  let u = lista.find((x) => x.email === email);
  if (!u) {
    u = await j(await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: H, body: JSON.stringify({ email, password, email_confirm: true }) }));
    console.log('Usuario creado:', email);
  } else {
    await fetch(`${URL_}/auth/v1/admin/users/${u.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ password }) });
  }
  const fila = (await j(await fetch(`${URL_}/rest/v1/usuarios?id=eq.${modelo.id}&select=*`, { headers: SG })))[0];
  const copia = { ...fila, id: u.id, email, nombre: `QA device ${rol}`, es_prueba: true, cedula: null };
  delete copia.created_at; delete copia.updated_at;
  await fetch(`${URL_}/rest/v1/usuarios`, { method: 'POST', headers: SG, body: JSON.stringify(copia) });
  const roles = await j(await fetch(`${URL_}/rest/v1/usuarios_roles?usuario_id=eq.${modelo.id}&select=*`, { headers: SG }));
  for (const r of roles) {
    const c = { ...r, usuario_id: u.id }; delete c.id; delete c.created_at;
    await fetch(`${URL_}/rest/v1/usuarios_roles`, { method: 'POST', headers: SG, body: JSON.stringify(c) });
  }
  // Comprueba el login contra la API (si falla aquí, no es culpa del teléfono).
  const t = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: AK, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!t.ok) throw new Error(`El login por API falló (${t.status})`);
}

const adbBin = process.env.ADB || resolve(process.env.LOCALAPPDATA || '', 'Android/Sdk/platform-tools/adb.exe');
const adb = (...a) => execFileSync(adbBin, a, { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PKG = 'com.constructorasd.csdapp.dev';

async function verificarRedTelefono() {
  const dns = adb('shell', 'settings', 'get', 'global', 'private_dns_mode');
  // Prueba real: abre la URL de salud en el navegador del teléfono es lento; usamos conexión TCP vía `nc`.
  const host = new URL(URL_).hostname;
  let ok = false;
  try { ok = /rc=0/.test(adb('shell', `toybox nc -w 4 ${host} 443 </dev/null; echo rc=$?`)); } catch { ok = false; }
  console.log(`Private DNS actual: ${dns}. Prueba TCP ${host}:443 → ${ok ? 'ok' : 'fallo'}`);
  if (!ok) console.log('Si el login dice "Correo o contraseña incorrectos" con datos válidos, el teléfono no alcanza a Supabase: cambia de red o pon Private DNS = dns.google (Ajustes → Red).');
}

async function login() {
  const dev = adb('devices').split('\n').slice(1).filter((l) => /\bdevice$/.test(l.trim()));
  if (!dev.length) throw new Error('No hay teléfono conectado por ADB');
  const [w] = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/).slice(1).map(Number);
  const k = w / 1080;
  const tap = async (x, y, ms = 800) => { adb('shell', 'input', 'tap', String(Math.round(x * k)), String(Math.round(y * k))); await sleep(ms); };
  if (flag('--limpiar')) adb('shell', 'pm', 'clear', PKG);
  adb('shell', 'am', 'force-stop', PKG);
  adb('shell', 'am', 'start', '-n', `${PKG}/com.constructorasd.csdapp.MainActivity`);
  await sleep(10000);
  await tap(540, 1170, 1200);
  adb('shell', 'input', 'text', email);
  adb('shell', 'input', 'keyevent', '61'); await sleep(600);
  adb('shell', 'input', 'text', password); await sleep(600);
  adb('shell', 'input', 'keyevent', '4'); await sleep(800); // oculta el teclado
  await tap(540, 1635, 9000); // Entrar
  if (flag('--limpiar')) {
    for (let v = 0; v < 2; v++) { for (const [x, y] of [[306, 1135], [540, 1135], [774, 1135], [306, 1355]]) await tap(x, y, 350); await sleep(1500); }
    await sleep(4000);
  }
  if (flag('--primera-vez')) {
    await tap(400, 2245, 2500); // Empezar
    await tap(969, 192, 2500);  // Saltar (idioma/onboarding)
    await tap(540, 2130, 3500); // Ir a mi inicio
    await tap(540, 1507, 2500); // Acepto (política)
    await tap(540, 1068, 800); await tap(540, 1590, 3000); // Español → Continuar
    await tap(540, 2133, 2500); // Entendido (novedades)
    await tap(840, 871, 1500);  // Saltar tour
  }
  const ir = opt('--ir', null);
  if (ir) { adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `${PKG}:/${ir.startsWith('/') ? ir : '/' + ir}`); await sleep(3000); }
  console.log('Listo: sesión iniciada en el teléfono como', email);
}

await asegurarUsuario();
await verificarRedTelefono();
await login();
