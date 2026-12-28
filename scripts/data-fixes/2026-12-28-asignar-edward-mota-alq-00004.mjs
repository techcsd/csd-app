// EM · 28-dic-2026 (pedido de Xaviel) — Edward Mota no veía el telehandler MT X1840 en Alquiler ni podía reportar.
// Causa: se le asignó el vehículo en Flota, pero no figuraba como operador del contrato ALQ-00004 (la web solo crea
// personas externas nuevas, no asigna personal propio). Aditivo e idempotente. Reversa: activo=false en esa fila.
// Uso: node scripts/data-fixes/2026-12-28-asignar-edward-mota-alq-00004.mjs <ruta/.env.local>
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
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Accept-Profile': 'sgc', 'Content-Profile': 'sgc',
      'Content-Type': 'application/json', ...opts.headers },
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${body}`);
  return body ? JSON.parse(body) : null;
};

const USUARIO = '9ac67e68-3869-42c5-b47a-b530253728f4'; // Edward Mota
const [contrato] = await api('alquiler_contratos?codigo=eq.ALQ-00004&estado=eq.activo&select=id');
if (!contrato) throw new Error('ALQ-00004 no existe o no está activo');

await api('alquiler_contrato_personas?on_conflict=contrato_id,usuario_id,papel', {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates' },
  body: JSON.stringify({ contrato_id: contrato.id, usuario_id: USUARIO, papel: 'operador', externo: false, activo: true }),
});
console.log(await api(`alquiler_contrato_personas?contrato_id=eq.${contrato.id}&select=usuario_id,papel,externo,activo`));
