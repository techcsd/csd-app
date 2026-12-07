import type { LecturaCotizacion } from '../models/cotizacion.model';

/**
 * EG2/EG3 — lógica pura (sin Angular) del relleno de «Subir cotización» a partir de
 * lo que lee la IA, y del emparejado del proveedor leído con los proveedores existentes.
 * Espeja la regla del servidor (`tec_proveedor_id_por_nombre`: nombre normalizado, id
 * solo si hay UN candidato) para que la app elija lo mismo que elegiría la web.
 */

/** Tolerancia al comparar montos (redondeos del documento). */
export const TOLERANCIA_MONTOS = 1;

const SUFIJOS_LEGALES = new Set(['srl', 'sa', 'sas', 'eirl', 'ltda', 'ltd', 'llc', 'inc', 'rd', 'cxa', 'cia']);

/** Minúsculas, sin acentos ni puntuación, sin sufijos legales (SRL, S.A., EIRL…). */
export function normalizarProveedor(nombre: string | null | undefined): string {
  const base = (nombre ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\./g, '') // «S.R.L.» → «srl», «S.A.» → «sa»
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((p) => p && !SUFIJOS_LEGALES.has(p));
  return base.join(' ');
}

/** Id del proveedor cuyo nombre normalizado coincide, SOLO si hay exactamente uno. */
export function emparejarProveedor<T extends { id: string; nombre: string; nombre_comercial?: string | null }>(
  leido: string | null | undefined,
  proveedores: readonly T[],
): T | null {
  const n = normalizarProveedor(leido);
  if (!n) return null;
  const candidatos = proveedores.filter(
    (p) => normalizarProveedor(p.nombre) === n || normalizarProveedor(p.nombre_comercial) === n,
  );
  return candidatos.length === 1 ? candidatos[0] : null;
}

function esNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Subtotal: el LEÍDO; si falta, `total − itbis`; si no, la suma de los renglones
 * (precio × cantidad). Redondeado a centavos. null si nada alcanza.
 */
export function calcularSubtotal(l: Pick<LecturaCotizacion, 'subtotal' | 'total' | 'itbis' | 'articulos'>): number | null {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (esNum(l.subtotal)) return r2(l.subtotal);
  if (esNum(l.total) && esNum(l.itbis)) return r2(l.total - l.itbis);
  const suma = (l.articulos ?? []).reduce((acc, a) => acc + (esNum(a.precio) ? a.precio * (esNum(a.cantidad) ? a.cantidad : 1) : 0), 0);
  return suma > 0 ? r2(suma) : null;
}

/** ¿subtotal + ITBIS ≈ total? Si falta alguno de los tres, no hay nada que avisar (true). */
export function montosCuadran(subtotal: number | null, itbis: number | null, total: number | null): boolean {
  if (!esNum(subtotal) || !esNum(total)) return true;
  return Math.abs(subtotal + (esNum(itbis) ? itbis : 0) - total) <= TOLERANCIA_MONTOS;
}
