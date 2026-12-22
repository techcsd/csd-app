import { elementoDeRutaApp, rutaPendienteDeWeb } from './ruta-pendiente.util';

const ID = '3f2c9b1e-5a4d-4e6f-8a7b-1c2d3e4f5a6b';

describe('rutaPendienteDeWeb (EM17 / EM11.6)', () => {
  it('sin ruta: nada que abrir', () => {
    expect(rutaPendienteDeWeb(null)).toEqual({ ruta: null, soloWeb: false });
    expect(rutaPendienteDeWeb('  ')).toEqual({ ruta: null, soloWeb: false });
  });
  it('reporte exacto de em17 → admin/reportes con id y se verificará que exista', () => {
    const r = rutaPendienteDeWeb(`/admin/reportes?id=${ID}`);
    expect(r.ruta).toBe(`/admin/reportes?id=${ID}`);
    expect(r.elemento).toEqual({ tipo: 'reporte', id: ID });
  });
  it('filtro «sin responder > 48 h» de em11 conserva estado y mas_de', () => {
    expect(rutaPendienteDeWeb('/admin/reportes?estado=abierto&mas_de=48h').ruta).toBe('/admin/reportes?estado=abierto&mas_de=48h');
  });
  it('pendientes de cierre, requisiciones y combustible de em11', () => {
    expect(rutaPendienteDeWeb('/inventario/pendientes-cierre').ruta).toBe('/transporte/conduces-por-cerrar');
    expect(rutaPendienteDeWeb('/inventario/requisiciones').ruta).toBe('/solicitudes/bandeja');
    expect(rutaPendienteDeWeb('/flota/combustible').ruta).toBe('/transporte/combustible-log');
  });
  it('requisición, conduce y echada con id abren el elemento exacto', () => {
    expect(rutaPendienteDeWeb(`/inventario/requisiciones/${ID}`)).toEqual({ ruta: `/solicitudes/requisicion/${ID}`, soloWeb: false, elemento: { tipo: 'requisicion', id: ID } });
    expect(rutaPendienteDeWeb(`/inventario/conduces/${ID}`).ruta).toBe(`/transporte/conduce-detalle/${ID}`);
    expect(rutaPendienteDeWeb(`/flota/combustible?echada=${ID}`).ruta).toBe(`/transporte/echada/${ID}`);
  });
  it('rutas que la app ya tiene pasan tal cual; las que no, se abren en la web', () => {
    expect(rutaPendienteDeWeb('/transporte/mis-trabajos').ruta).toBe('/transporte/mis-trabajos');
    expect(rutaPendienteDeWeb('/finanzas/estado-de-cuenta')).toEqual({ ruta: null, soloWeb: true });
  });
});

describe('elementoDeRutaApp', () => {
  it('reconoce los destinos con id', () => {
    expect(elementoDeRutaApp(`/transporte/conduce-detalle/${ID}`)).toEqual({ tipo: 'conduce', id: ID });
    expect(elementoDeRutaApp(`/transporte/echada/${ID}`)).toEqual({ tipo: 'echada', id: ID });
    expect(elementoDeRutaApp(`/solicitudes/requisicion/${ID}`)).toEqual({ tipo: 'requisicion', id: ID });
    expect(elementoDeRutaApp(`/admin/reportes?id=${ID}`)).toEqual({ tipo: 'reporte', id: ID });
  });
  it('lo demás no tiene elemento', () => {
    expect(elementoDeRutaApp('/transporte/conduces')).toBeNull();
    expect(elementoDeRutaApp('/transporte/conduce-detalle/no-es-uuid')).toBeNull();
    expect(elementoDeRutaApp(null)).toBeNull();
  });
});
