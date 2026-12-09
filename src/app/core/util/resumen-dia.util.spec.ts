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

describe('EH8 — bajo mínimo agrupado por artículo', () => {
  const almacenes = Array.from({ length: 12 }, (_, i) =>
    h(`b${i}`, `1 artículo(s) bajo mínimo en Almacén ${i}`, { detalle: 'RADIO BAOFENG: 0/5', severidad: 'alta' }));
  it('12 almacenes con el mismo artículo → UNA fila «RADIO BAOFENG — 12 almacenes»', () => {
    const g = agruparResumenDia(almacenes);
    expect(g).toHaveLength(1);
    expect(g[0].clave).toBe('bajo_minimo');
    expect(g[0].total).toBe(12);
    expect(g[0].items).toHaveLength(1);
    expect(g[0].items[0].titulo).toBe('RADIO BAOFENG — 12 almacenes');
    expect(g[0].items[0].detalle).toBe('Sin existencia en todos.');
    expect(g[0].items[0].miembros).toHaveLength(12);
  });
});

describe('EH15 — Flota: ningún hallazgo cae en «Otros»', () => {
  // los 16 hallazgos de la captura de Raykler
  const flota = [
    h('m1', 'Matrícula vencido', { detalle: 'L571938', origen: 'vehiculos', severidad: 'alta' }),
    h('m2', 'Matrícula vencido', { detalle: 'L561114', origen: 'vehiculos', severidad: 'alta' }),
    h('e1', 'Echada anormal (L542136)', { origen: 'registros_combustible', detalle: '10.5 km/gal' }),
    h('e2', 'Echada anormal (L571938)', { origen: 'registros_combustible', detalle: '11.2 km/gal' }),
    h('e3', 'Echada anormal (L473027)', { origen: 'registros_combustible', detalle: '201.56 km/gal' }),
    ...['L571938', 'A111111', 'B222222', 'C333333'].map((p, i) =>
      h(`g${i}`, `Vehículo en uso sin señal: ${p}`, { origen: 'chofer_ultima_posicion' })),
    ...['G661182', 'A111111', 'B222222', 'C333333'].map((p, i) =>
      h(`i${i}`, `Inspección sin completar: ${p}`, { origen: 'checklists_vehiculo' })),
    ...[1, 2, 3].map((n) => h(`t${n}`, 'Transferencia de conduce sin responder', { origen: 'conduce_transferencias' })),
  ];
  const g = agruparResumenDia(flota);
  it('sin grupo «otros»', () => expect(g.find((x) => x.clave === 'otros')).toBeUndefined());
  it('grupos de Flota en orden', () => {
    expect(g.map((x) => x.clave)).toEqual(['combustible', 'documentos_vehiculo', 'vehiculos_uso']);
  });
  it('título plural sin la placa del primero, y placas en el detalle (hasta 3 + «y N más»)', () => {
    const uso = g.find((x) => x.clave === 'vehiculos_uso')!;
    const sinSenal = uso.items.find((i) => i.titulo.includes('sin señal'))!;
    expect(sinSenal.titulo).toBe('4 vehículos en uso sin señal GPS');
    expect(sinSenal.detalle).toBe('L571938, A111111, B222222 y 1 más');
    expect(uso.items.find((i) => i.titulo.includes('inspecciones'))!.titulo).toBe('4 inspecciones sin completar');
  });
  it('3 echadas anormales en una fila', () => {
    const c = g.find((x) => x.clave === 'combustible')!;
    expect(c.items).toHaveLength(1);
    expect(c.items[0].titulo).toBe('3 echadas anormales');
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
