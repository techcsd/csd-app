/** EL3.4 — reglas del cierre administrativo de conduces (espejo de `cerrar_conduces_administrativo`). */
export const MIN_MOTIVO_CIERRE = 5;
export const MAX_CIERRE_ADMIN = 200;

/** El servidor exige motivo de ≥5 caracteres (sin contar espacios de los bordes). */
export function motivoCierreValido(motivo: string | null | undefined): boolean {
  return (motivo ?? '').trim().length >= MIN_MOTIVO_CIERRE;
}

/** Convierte una fila de `conduces_por_cerrar` a un objeto tipado (tolerante a columnas faltantes). */
export function filaPorCerrar(r: Record<string, unknown>): {
  id: string;
  codigo: string;
  created_at: string;
  dias_abierto: number;
  estado: string;
  despachante: string | null;
  destino_texto: string | null;
  tiene_confirmaciones: boolean;
} {
  const id = String(r['id'] ?? '');
  return {
    id,
    codigo: typeof r['codigo'] === 'string' && r['codigo'] ? (r['codigo'] as string) : id.slice(0, 8).toUpperCase(),
    created_at: String(r['created_at'] ?? ''),
    dias_abierto: Number(r['dias_abierto'] ?? 0) || 0,
    estado: String(r['estado'] ?? ''),
    despachante: typeof r['despachante'] === 'string' ? (r['despachante'] as string) : null,
    destino_texto: typeof r['destino_texto'] === 'string' ? (r['destino_texto'] as string) : null,
    tiene_confirmaciones: r['tiene_confirmaciones'] === true,
  };
}

/** EM11.4 — «Cerrar como entregados en su momento» (`conduces_cerrar_en_su_momento`: admin o módulo inventario). */
export const MIN_MOTIVO_MOMENTO = 10;
export const MAX_CIERRE_MOMENTO = 100;

/** El servidor exige motivo de ≥10 caracteres para el cierre «en su momento». */
export function motivoMomentoValido(motivo: string | null | undefined): boolean {
  return (motivo ?? '').trim().length >= MIN_MOTIVO_MOMENTO;
}

/** La fecha real de entrega: formato AAAA-MM-DD y no puede ser futura (`hoy` también en AAAA-MM-DD). */
export function fechaMomentoValida(fecha: string | null | undefined, hoy: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '') && (fecha as string) <= hoy;
}
