import { crearFetchConTope, esLecturaRest } from './fetch-con-tope';

const REST = 'https://x.supabase.co/rest/v1/articulos?select=*';

describe('fetch-con-tope (ED7)', () => {
  it('solo GET/HEAD a /rest/v1/ cuentan como lectura', () => {
    expect(esLecturaRest(REST)).toBe(true);
    expect(esLecturaRest(REST, { method: 'HEAD' })).toBe(true);
    expect(esLecturaRest(REST, { method: 'POST' })).toBe(false);
    expect(esLecturaRest('https://x.supabase.co/rest/v1/rpc/algo', { method: 'POST' })).toBe(false);
    expect(esLecturaRest('https://x.supabase.co/storage/v1/object/a')).toBe(false);
    expect(esLecturaRest('https://x.supabase.co/functions/v1/e')).toBe(false);
  });

  it('una lectura que no responde se aborta al cumplirse el tope', async () => {
    const colgado = (_i: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal?.reason)));
    const f = crearFetchConTope(colgado, 30);
    await expect(f(REST)).rejects.toMatchObject({ name: 'TimeoutError' });
  });

  it('una escritura NO se toca (sin señal añadida, sin tope)', async () => {
    let signal: AbortSignal | null | undefined = undefined;
    const base = async (_i: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal;
      return new Response('ok');
    };
    const f = crearFetchConTope(base, 10);
    await f(REST, { method: 'POST' });
    expect(signal).toBeUndefined();
  });

  it('una lectura rápida pasa y respeta la señal externa', async () => {
    const f = crearFetchConTope(async () => new Response('ok'), 1000);
    expect(await (await f(REST)).text()).toBe('ok');
    const ext = new AbortController();
    ext.abort();
    const colgado = (_i: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_r, rej) => {
        if (init?.signal?.aborted) rej(new Error('abortada'));
      });
    await expect(crearFetchConTope(colgado, 1000)(REST, { signal: ext.signal })).rejects.toThrow('abortada');
  });
});
