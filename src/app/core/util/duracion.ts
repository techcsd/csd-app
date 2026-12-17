/**
 * AI4 / EJ1 — Duración legible a partir de minutos:
 *   `< 60`    → `45 min`
 *   `>= 60`   → `5 h 33 min`  (o `5 h` si no hay minutos)
 *   `>= 24 h` → `2 d 3 h`     (o `2 d` si no hay horas)
 * Espeja `formatearDuracion` de SGC web. Úsala en TODA duración mostrada al
 * usuario (rutas, conduces, tiempo sin señal); nunca minutos crudos ("333 min").
 */
export function formatearDuracion(minutos: number | string | null | undefined): string {
  if (minutos == null || minutos === '') return '—';
  const total = Math.round(Number(minutos));
  if (isNaN(total) || total < 0) return '—';
  if (total < 60) return `${total} min`;
  if (total < 1440) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return m > 0 ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  return h > 0 ? `${d} d ${h} h` : `${d} d`;
}
