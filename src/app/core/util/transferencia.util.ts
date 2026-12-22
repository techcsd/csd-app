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

/** EM15 — forma mínima de una op del outbox atascada para decidir qué decirle a la persona. */
export interface OpTransferenciaAtascada {
  estado: string;
  error_msg?: string;
  error_motivo?: string;
  error_code?: string;
}

/** EM15 — ¿esta aceptación atascada espera que la persona ELIJA un vehículo? (el servidor dijo `sin_vehiculo`). */
export function opEsperaVehiculo(op: OpTransferenciaAtascada): boolean {
  if (op.estado !== 'error') return false;
  if (op.error_motivo === 'sin_vehiculo') return true;
  return esSinVehiculo({ message: op.error_msg, code: op.error_code });
}

/** EM15 — texto claro (nunca mudo) de por qué una aceptación sigue sin enviarse. */
export function motivoTransferenciaAtascada(op: OpTransferenciaAtascada): string {
  if (opEsperaVehiculo(op)) return 'Falta elegir con qué vehículo lo vas a llevar.';
  return op.error_msg?.trim() || 'No se pudo enviar. Toca Reintentar.';
}

/** EM15 — qué decir de este conduce según sus transferencias abiertas. */
export interface TransferenciaDeConduce {
  /** Yo ofrecí este conduce a… (nombre) y aún no responde. */
  ofrecidaA: string | null;
  /** Me ofrecieron este conduce: id de la transferencia para ir a aceptarla. */
  recibidaId: string | null;
  /** Ya la acepté en el teléfono y falta que salga (el conduce YA es mío en pantalla). */
  aceptadaLocal: boolean;
}

/**
 * EM15 — junta las ofertas que me hicieron, las que yo hice y las aceptaciones aún en el outbox para UN conduce.
 * Función pura (se prueba sin red). `idsAceptadasLocal` = `payload.transferencia_id` de las ops `conduce_transf_aceptar` vivas.
 */
export function transferenciaDeConduce(
  salidaId: string,
  recibidas: Array<{ id: string; salida_id: string; estado: string }>,
  ofrecidas: Array<{ id: string; salida_id: string; estado: string; a_nombre: string | null }>,
  idsAceptadasLocal: string[],
): TransferenciaDeConduce {
  const rec = recibidas.find((t) => t.salida_id === salidaId && t.estado === 'ofrecida') ?? null;
  const ofr = ofrecidas.find((t) => t.salida_id === salidaId && t.estado === 'ofrecida') ?? null;
  const aceptadaLocal = !!rec && idsAceptadasLocal.includes(rec.id);
  return {
    ofrecidaA: ofr ? ofr.a_nombre || '—' : null,
    recibidaId: rec && !aceptadaLocal ? rec.id : null,
    aceptadaLocal,
  };
}
