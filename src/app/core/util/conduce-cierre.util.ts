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
