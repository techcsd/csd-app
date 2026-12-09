/** Solo lo que se usa del cliente (el cliente de la app trabaja sobre el esquema sgc). */
interface ClienteConFunciones {
  functions: { invoke: (nombre: string, opts: { body: Record<string, unknown> }) => PromiseLike<unknown> };
}

/**
 * EH6 — antes de VALIDAR una salida/conduce, lee EN VIVO la cantidad real de Odoo de los artículos del almacén
 * (edge `odoo-stock-refrescar`, 166-F5) para que el servidor valide contra la existencia de verdad y no contra una copia
 * atrasada («SGC dice 0 y Odoo tiene»). Best-effort: tope de 5 s, nunca lanza, y si la edge no existe, Odoo no responde
 * o no hay red, el envío sigue con la copia local (el trabajo de campo no se bloquea).
 */
export async function refrescarOdooAntesDeValidar(
  client: ClienteConFunciones,
  bodegaId: unknown,
  items: unknown,
  topeMs = 5000,
): Promise<void> {
  try {
    if (typeof bodegaId !== 'string' || !bodegaId || !Array.isArray(items)) return;
    const ids = [...new Set((items as { articulo_id?: unknown }[]).map((i) => i?.articulo_id).filter((x): x is string => typeof x === 'string'))].slice(0, 200);
    if (!ids.length) return;
    await Promise.race([
      client.functions.invoke('odoo-stock-refrescar', { body: { bodega_id: bodegaId, articulo_ids: ids } }),
      new Promise((resolve) => setTimeout(resolve, topeMs)),
    ]);
  } catch {
    /* sin edge / sin red: se valida con la copia local */
  }
}
