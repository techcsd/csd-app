// EM · 28-dic-2026 (pedido de Xaviel) — Edward Mota es chofer de la empresa; el rol «Operador de alquiler (externo)» se le
// añadió ese día intentando que viera el telehandler. Con la asignación al contrato ya no lo necesita.
// Idempotente. Reversa: volver a marcarle el rol en Administración › Usuarios.
// Uso: node scripts/data-fixes/2026-12-28-quitar-rol-externo-edward-mota.mjs <ruta/.env.local>
import fs from 'node:fs';

const env = Object.fromEntries(
  fs.readFileSync(process.argv[2] ?? '.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
);
const key = env.SUPABASE_SERVICE_ROLE_KEY_PROD;
const api = async (path, opts = {}) => {
  const r = await fetch(`${env.SUPABASE_URL_PROD}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Accept-Profile': 'sgc', 'Content-Profile': 'sgc', ...opts.headers },
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${body}`);
  return body ? JSON.parse(body) : null;
};

const USUARIO = '9ac67e68-3869-42c5-b47a-b530253728f4'; // Edward Mota
const [rol] = await api('roles?codigo=eq.alquiler_externo&select=id');
const otros = await api(`usuarios_roles?usuario_id=eq.${USUARIO}&rol_id=neq.${rol.id}&select=rol_id`);
if (!otros.length) throw new Error('No tiene otro rol: quitarlo lo dejaría sin acceso');
await api(`usuarios_roles?usuario_id=eq.${USUARIO}&rol_id=eq.${rol.id}`, { method: 'DELETE' });
console.log(await api(`usuarios_roles?usuario_id=eq.${USUARIO}&select=rol_id`));
