import { describe, expect, it, vi } from 'vitest';
import { refrescarOdooAntesDeValidar } from './odoo-refresco.util';

const cliente = (invoke: (n: string, o: { body: Record<string, unknown> }) => PromiseLike<unknown>) => ({ functions: { invoke } });

describe('refrescarOdooAntesDeValidar (EH6)', () => {
  it('llama a odoo-stock-refrescar con el almacén y los artículos únicos', async () => {
    const invoke = vi.fn().mockResolvedValue({});
    await refrescarOdooAntesDeValidar(cliente(invoke), 'bod-1', [{ articulo_id: 'a' }, { articulo_id: 'a' }, { articulo_id: 'b' }]);
    expect(invoke).toHaveBeenCalledWith('odoo-stock-refrescar', { body: { bodega_id: 'bod-1', articulo_ids: ['a', 'b'] } });
  });
  it('sin almacén o sin artículos no llama a nada', async () => {
    const invoke = vi.fn();
    await refrescarOdooAntesDeValidar(cliente(invoke), null, [{ articulo_id: 'a' }]);
    await refrescarOdooAntesDeValidar(cliente(invoke), 'bod-1', []);
    await refrescarOdooAntesDeValidar(cliente(invoke), 'bod-1', undefined);
    expect(invoke).not.toHaveBeenCalled();
  });
  it('si la edge falla o lanza, NO lanza (el envío sigue con la copia local)', async () => {
    const invoke = vi.fn().mockRejectedValue(new Error('sin red'));
    await expect(refrescarOdooAntesDeValidar(cliente(invoke), 'bod-1', [{ articulo_id: 'a' }])).resolves.toBeUndefined();
  });
  it('si la edge no responde, sigue tras el tope', async () => {
    const invoke = vi.fn().mockReturnValue(new Promise(() => {}));
    const t0 = Date.now();
    await refrescarOdooAntesDeValidar(cliente(invoke), 'bod-1', [{ articulo_id: 'a' }], 50);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
