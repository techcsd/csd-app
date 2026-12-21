// EL-H1 — aceptar una transferencia de conduce cuando no hay con qué vehículo llevarlo.

/**
 * ¿El rechazo del servidor es «sin vehículo»? (SGC EL4: código `sin_vehiculo`, texto «Elige el vehículo con el que
 * vas a llevarlo»). Se reconoce por código o por texto; el NOT NULL crudo de `rutas.vehiculo_id` (versión anterior al
 * arreglo del servidor) también cuenta, para dar el mismo mensaje claro.
 */
export function esSinVehiculo(err: { message?: string; code?: string; details?: unknown; hint?: unknown } | null | undefined): boolean {
  if (!err) return false;
  const txt = `${err.message ?? ''} ${typeof err.details === 'string' ? err.details : ''} ${typeof err.hint === 'string' ? err.hint : ''}`.toLowerCase();
  return (
    txt.includes('sin_vehiculo') ||
    txt.includes('elige el vehículo') ||
    txt.includes('elige el vehiculo') ||
    (txt.includes('vehiculo_id') && txt.includes('null value') && txt.includes('rutas'))
  );
}
