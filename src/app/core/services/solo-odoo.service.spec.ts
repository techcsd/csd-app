import { articuloSeleccionable } from './solo-odoo.service';

describe('articuloSeleccionable (EM16)', () => {
  it('apagado: todo se puede elegir', () => {
    expect(articuloSeleccionable({ id: 'a', odoo_product_id: null }, false)).toBe(true);
  });
  it('encendido: solo los vinculados a Odoo', () => {
    expect(articuloSeleccionable({ id: 'a', odoo_product_id: 839 }, true)).toBe(true);
    expect(articuloSeleccionable({ id: 'a', odoo_product_id: null }, true)).toBe(false);
    expect(articuloSeleccionable({ id: 'a', odoo_product_id: 0 }, true)).toBe(false);
  });
  it('encendido: el que ya estaba elegido se conserva', () => {
    expect(articuloSeleccionable({ id: 'a', odoo_product_id: null }, true, 'a')).toBe(true);
  });
  it('encendido: sin el dato (caché vieja) no se esconde', () => {
    expect(articuloSeleccionable({ id: 'a' }, true)).toBe(true);
  });
});
