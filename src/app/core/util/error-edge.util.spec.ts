import { leerErrorEdge } from './error-edge.util';

describe('leerErrorEdge', () => {
  it('lee {error, codigo} del Response de supabase-js', async () => {
    const context = new Response(JSON.stringify({ error: 'No hay saldo en el servicio de transcripción.', codigo: 'stt_sin_saldo' }), { status: 402 });
    const r = await leerErrorEdge({ message: 'Edge Function returned a non-2xx status code', context });
    expect(r.codigo).toBe('stt_sin_saldo');
    expect(r.mensaje).toContain('saldo');
  });
  it('cae a un texto simple si el cuerpo no es JSON', async () => {
    const r = await leerErrorEdge({ context: new Response('boom', { status: 500 }) });
    expect(r.codigo).toBeNull();
    expect(r.mensaje).toContain('No se pudo procesar');
  });
  it('sin context no revienta', async () => {
    expect((await leerErrorEdge(new Error('x'))).mensaje).toContain('No se pudo procesar');
  });
});
