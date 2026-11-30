/**
 * ¿El error del servidor es de PERMISO (no de conexión)? Postgres devuelve 42501 (insufficient_privilege) y nuestros RPC
 * lanzan «No autorizado» con ese código. Hotfix 30-nov (Manolo Durán): «Por despachar» mostraba «Revisa la conexión» cuando en
 * realidad el servidor le negaba el acceso al detalle; la persona reintentaba sin que sirviera de nada.
 */
export function esSinPermiso(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const o = e as { code?: unknown; message?: unknown };
  if (o.code === '42501') return true;
  const m = typeof o.message === 'string' ? o.message : '';
  return /no autorizado|permission denied|row-level security|not authorized/i.test(m);
}
