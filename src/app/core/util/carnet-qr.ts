// EI3 — parser del QR del carnet de personal de obra (compartido con el contrato de SGC).
// El QR codifica `<origen>/verificar/<carnet>` (prod o dev); también se acepta el número
// suelto (`CSD-000123`, o solo los dígitos `123`) por si el ingeniero lo escribe a mano.
// El número NO otorga permisos: solo identifica el carnet; el servidor/RLS deciden qué se ve.

/** Orígenes válidos del enlace de verificación (prod, dev y desarrollo local; EJ5-H: también la
 *  dirección vieja `sgc-ashen.vercel.app`, de carnets ya impresos desde ahí). */
const HOSTS_OK = /(^|\.)sgcconstructorasd\.com$|^sgc-ashen\.vercel\.app$|^localhost$|^127\.0\.0\.1$/i;

const CARNET = /^CSD-(\d{1,10})$/i;

/** Normaliza a `CSD-######` (6 dígitos mínimo). */
function normalizar(digitos: string): string {
  return `CSD-${digitos.padStart(6, '0')}`;
}

/** Extrae el número de carnet de lo que leyó la cámara o escribió el usuario. `null` = no es un carnet. */
export function extraerCarnet(texto: string | null | undefined): string | null {
  const t = (texto ?? '').trim();
  if (!t) return null;

  // Número suelto: CSD-000123 / csd-123 / 123
  const m = CARNET.exec(t);
  if (m) return normalizar(m[1]);
  if (/^\d{1,10}$/.test(t)) return normalizar(t);

  // URL de verificación.
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !HOSTS_OK.test(u.hostname)) return null;
  const seg = /^\/verificar\/([^/]+)\/?$/.exec(u.pathname);
  if (!seg) return null;
  let raw = seg[1];
  try {
    raw = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const mm = CARNET.exec(raw.trim());
  return mm ? normalizar(mm[1]) : null;
}
