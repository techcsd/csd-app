// EO2 — checklist de ingreso de un empleado nuevo (`rrhh_ingreso_detalle`).

export interface IngresoItem {
  id: string;
  titulo: string;
  hecho: boolean;
  nota: string | null;
}

export interface IngresoBloque {
  bloque: number;
  titulo: string;
  items: IngresoItem[];
}

export const BLOQUE_HERRAMIENTAS = 4;

const TITULOS: Record<number, string> = {
  1: 'Lo que nos entrega',
  2: 'Cuentas y equipo',
  3: 'Carpetas de Drive',
  4: 'Cómo trabajamos aquí',
};

/** Acepta la lista de ítems sola o `{ items: [...] }`. null = no hay nada que mostrar. */
export function normalizarIngreso(raw: unknown): IngresoBloque[] | null {
  const items = Array.isArray(raw) ? raw : (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  const porBloque = new Map<number, IngresoItem[]>();
  for (const x of items as Record<string, unknown>[]) {
    const bloque = Number(x?.['bloque']);
    // «no aplica» no cuenta (igual que el total del servidor).
    if (!x?.['id'] || !x['titulo'] || !TITULOS[bloque] || x['estado'] === 'no_aplica') continue;
    const fila: IngresoItem = {
      id: String(x['id']),
      titulo: String(x['titulo']),
      hecho: x['estado'] === 'completado',
      nota: String(x['nota'] || x['descripcion'] || '') || null,
    };
    porBloque.set(bloque, [...(porBloque.get(bloque) ?? []), fila]);
  }
  if (!porBloque.size) return null;
  return [...porBloque.entries()].sort((a, b) => a[0] - b[0]).map(([bloque, lista]) => ({ bloque, titulo: TITULOS[bloque], items: lista }));
}
