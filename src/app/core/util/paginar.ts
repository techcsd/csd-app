// EI12 — PostgREST corta cada respuesta en 1000 filas SIN error: una lista grande (artículos,
// existencias) llegaba incompleta y la app mostraba "menos stock" / artículos que faltan.
// `leerTodo` pide bloques de 1000 con `.range()` hasta agotar; la consulta DEBE tener orden estable.
const BLOQUE = 1000;

export async function leerTodo<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; ; desde += BLOQUE) {
    const { data, error } = await pagina(desde, desde + BLOQUE - 1);
    if (error) throw new Error(error.message);
    const filas = data ?? [];
    out.push(...filas);
    if (filas.length < BLOQUE) break;
  }
  return out;
}
