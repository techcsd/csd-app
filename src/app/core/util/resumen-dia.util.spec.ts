import { describe, expect, it } from 'vitest';
import { agruparResumenDia, claveDeGrupo, horasADias, HallazgoResumen, rutaApp } from './resumen-dia.util';

const h = (id: string, titulo: string, extra: Partial<HallazgoResumen> = {}): HallazgoResumen => ({
  id, severidad: 'media', titulo, detalle: null, ruta: null, ...extra,
});

describe('horasADias (EG9)', () => {
  it('1776 h → 74 días', () => expect(horasADias('Lleva 1776 h sin aprobarse')).toBe('Lleva 74 días sin aprobarse'));
  it('menos de 48 h se queda en horas', () => expect(horasADias('Lleva 30 h')).toBe('Lleva 30 h'));
  it('vacío', () => expect(horasADias(null)).toBe(''));
});

describe('agruparResumenDia (EG9)', () => {
  const disc = Array.from({ length: 21 }, (_, i) =>
    h(`d${i}`, `Discrepancia con Odoo (picking a no validado) — CND-00${i}`, {
      origen: 'odoo_discrepancias', detalle: `A está en estado cancel. Abierta hace ${13 + (i % 2)} día(s).`, severidad: 'alta',
    }));

  it('agrupa 21 discrepancias casi idénticas en UNA tarjeta («21 conduces con A cancelado en Odoo»)', () => {
    const g = agruparResumenDia(disc);
    expect(g).toHaveLength(1);
    expect(g[0].clave).toBe('odoo');
    expect(g[0].total).toBe(21);
    expect(g[0].items).toHaveLength(1);
    expect(g[0].items[0].titulo).toBe('21 conduces con A cancelado en Odoo');
    expect(g[0].items[0].cantidad).toBe(21);
    expect(g[0].items[0].miembros).toHaveLength(21);
  });

  it('un grupo de menos de 3 repetidos NO se colapsa', () => {
    const g = agruparResumenDia([h('1', 'Solicitud REQ-1 atascada', { origen: 'solicitudes_material' }), h('2', 'Solicitud REQ-2 atascada — distinta', { origen: 'solicitudes_material', detalle: 'x' })]);
    expect(g[0].clave).toBe('requisiciones');
    expect(g[0].items).toHaveLength(2);
  });

  it('separa por grupo, en orden fijo, y las horas pasan a días', () => {
    const g = agruparResumenDia([
      h('b', '2 artículo(s) bajo mínimo en Bodega X'),
      h('r', 'Solicitud REQ-9 atascada', { origen: 'solicitudes_material', detalle: 'Lleva 1776 h sin aprobarse', severidad: 'critica' }),
      h('o', 'Otra cosa'),
    ]);
    expect(g.map((x) => x.clave)).toEqual(['requisiciones', 'bajo_minimo', 'otros']);
    expect(g[0].items[0].detalle).toBe('Lleva 74 días sin aprobarse');
    expect(g[0].urgentes).toBe(1);
  });

  it('claveDeGrupo reconoce «conduces por cerrar»', () => {
    expect(claveDeGrupo({ titulo: '24 conduce(s) por cerrar', origen: null, ruta: null })).toBe('conduces');
  });
});

describe('rutaApp (EG9)', () => {
  it('mapea rutas web con equivalente en la app', () => {
    expect(rutaApp('/inventario/pendientes-cierre')).toBe('/transporte/conduces-pendientes');
    expect(rutaApp('/inventario/requisiciones/')).toBe('/solicitudes/bandeja');
  });
  it('sin equivalente → null (se abre la web)', () => {
    expect(rutaApp('/inventario/ajustes-odoo')).toBeNull();
    expect(rutaApp(null)).toBeNull();
  });
});
