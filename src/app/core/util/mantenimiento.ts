/**
 * EN2 — único cálculo del próximo mantenimiento y de su aviso (mismo criterio que la
 * web y que `sgc.mant_umbral_aviso`): aviso = 20 % del intervalo, mínimo 100 km / 5 h,
 * con tope en `flota_config` (umbral_precita_km / umbral_precita_horas).
 */
export interface TopesAviso {
  km: number;
  horas: number;
}

export const TOPES_AVISO_DEFAULT: TopesAviso = { km: 500, horas: 25 };

export interface DatosMantenimiento {
  medida_uso?: string | null;
  /** Lectura (km u horas, según `medida_uso`) del último mantenimiento. */
  km_ultimo_mantenimiento: number | null;
  intervalo_mantenimiento_km?: number | null;
  intervalo_mantenimiento_horas?: number | null;
  /** Lectura que anotó el taller para ESTE ciclo; manda sobre el intervalo. */
  proximo_objetivo?: number | null;
  /** Topes de `flota_config` (los adjunta `getVehiculoDetalle`). */
  topes?: TopesAviso;
}

export interface EstadoMantenimiento {
  estado: 'ok' | 'pre_cita' | 'vencido';
  /** Lo que falta (negativo = pasado). */
  faltan: number;
  proximo: number;
}

export function intervaloMantenimiento(v: DatosMantenimiento): number {
  return v.medida_uso === 'horas'
    ? (v.intervalo_mantenimiento_horas ?? 250)
    : (v.intervalo_mantenimiento_km ?? 5000);
}

export function umbralAviso(intervalo: number, medida: string | null | undefined, topes: TopesAviso = TOPES_AVISO_DEFAULT): number {
  const horas = medida === 'horas';
  return Math.min(horas ? topes.horas : topes.km, Math.max(horas ? 5 : 100, intervalo * 0.2));
}

export function proximoMantenimiento(v: DatosMantenimiento): number | null {
  if (v.proximo_objetivo != null) return v.proximo_objetivo;
  return v.km_ultimo_mantenimiento == null ? null : v.km_ultimo_mantenimiento + intervaloMantenimiento(v);
}

export function estadoMantenimiento(v: DatosMantenimiento | null | undefined, lectura: number | null | undefined): EstadoMantenimiento | null {
  if (!v || lectura == null || lectura <= 0) return null;
  const proximo = proximoMantenimiento(v);
  if (proximo == null) return null;
  const faltan = proximo - lectura;
  const aviso = umbralAviso(intervaloMantenimiento(v), v.medida_uso, v.topes);
  return { estado: faltan <= 0 ? 'vencido' : faltan <= aviso ? 'pre_cita' : 'ok', faltan, proximo };
}

/** EN1-b — ¿cerrar este mantenimiento exige la lectura? Sin ficha a mano (no se sabe) también. */
export function cierreExigeLectura(m: { tipo: string; incluye_preventivo?: boolean } | null | undefined): boolean {
  return !m || m.tipo === 'preventivo' || !!m.incluye_preventivo;
}

/** EN2-d — el próximo mantenimiento anotado debe quedar por delante de la lectura del trabajo. */
export function objetivoValido(objetivo: number | null, lectura: number | null): boolean {
  return objetivo == null || (objetivo > 0 && (lectura == null || objetivo > lectura));
}
