/**
 * ED7 (PROMPT-163, nota 4) — tope de tiempo para las LECTURAS a la API REST.
 *
 * Problema: 147 pantallas pintan un esqueleto mientras `loading=true`; si una consulta
 * se queda colgada (señal mala, servidor ocupado) el esqueleto no termina nunca y el
 * usuario no ve ni error ni "Reintentar". Con este tope, una lectura que no responde
 * en `TOPE_LECTURA_MS` se aborta y cae en el `catch` que ya tiene cada pantalla
 * (mensaje + reintento), en vez de quedarse colgada.
 *
 * Alcance deliberadamente estrecho: SOLO `GET`/`HEAD` a `/rest/v1/` (selects). NO toca
 * escrituras, RPC (POST), Storage, Auth ni Edge Functions: abortar una escritura que el
 * servidor sí aplicó produciría un reintento innecesario, y las subidas pueden tardar.
 */
export const TOPE_LECTURA_MS = 20_000;

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function urlDe(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function metodoDe(input: RequestInfo | URL, init?: RequestInit): string {
  const m = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : undefined);
  return (m ?? 'GET').toUpperCase();
}

/** ¿Es una lectura REST a la que se le aplica el tope? */
export function esLecturaRest(input: RequestInfo | URL, init?: RequestInit): boolean {
  const m = metodoDe(input, init);
  return (m === 'GET' || m === 'HEAD') && urlDe(input).includes('/rest/v1/');
}

export function crearFetchConTope(base: FetchFn = (i, n) => fetch(i, n), tope = TOPE_LECTURA_MS): FetchFn {
  return (input, init) => {
    if (!esLecturaRest(input, init)) return base(input, init);
    const ctrl = new AbortController();
    const externa = init?.signal;
    if (externa) {
      if (externa.aborted) ctrl.abort(externa.reason);
      else externa.addEventListener('abort', () => ctrl.abort(externa.reason), { once: true });
    }
    const t = setTimeout(() => ctrl.abort(new DOMException('La consulta tardó demasiado', 'TimeoutError')), tope);
    return base(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(t));
  };
}
