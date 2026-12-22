import { esSinVehiculo, motivoTransferenciaAtascada, opEsperaVehiculo, transferenciaDeConduce } from './transferencia.util';

describe('esSinVehiculo', () => {
  it('reconoce el código del servidor y su texto', () => {
    expect(esSinVehiculo({ message: 'sin_vehiculo', code: '22023' })).toBe(true);
    expect(esSinVehiculo({ message: 'Elige el vehículo con el que vas a llevarlo' })).toBe(true);
    expect(esSinVehiculo({ message: 'x', details: '{"campo":"vehiculo","motivo":"sin_vehiculo"}' })).toBe(true);
  });
  it('reconoce el NOT NULL crudo del error del 18-dic', () => {
    expect(esSinVehiculo({ message: 'null value in column "vehiculo_id" of relation "rutas" violates not-null constraint', code: '23502' })).toBe(true);
  });
  it('no confunde otros rechazos', () => {
    expect(esSinVehiculo({ message: 'violates foreign key constraint', code: '23503' })).toBe(false);
    expect(esSinVehiculo({ message: 'null value in column "foto_path" of relation "x"' })).toBe(false);
    expect(esSinVehiculo(null)).toBe(false);
  });
});

describe('transferencia atascada (EM15)', () => {
  it('espera vehículo cuando el servidor dijo sin_vehiculo (motivo o texto)', () => {
    expect(opEsperaVehiculo({ estado: 'error', error_motivo: 'sin_vehiculo' })).toBe(true);
    expect(opEsperaVehiculo({ estado: 'error', error_msg: 'Elige el vehículo con el que vas a llevarlo.' })).toBe(true);
  });
  it('una op que no está en error o falló por otra causa no pide vehículo', () => {
    expect(opEsperaVehiculo({ estado: 'pending', error_motivo: 'sin_vehiculo' })).toBe(false);
    expect(opEsperaVehiculo({ estado: 'error', error_msg: 'Esta transferencia ya fue resuelta' })).toBe(false);
  });
  it('siempre da un motivo legible', () => {
    expect(motivoTransferenciaAtascada({ estado: 'error', error_motivo: 'sin_vehiculo' })).toContain('vehículo');
    expect(motivoTransferenciaAtascada({ estado: 'error', error_msg: 'Esta transferencia ya fue resuelta' })).toBe('Esta transferencia ya fue resuelta');
    expect(motivoTransferenciaAtascada({ estado: 'error' })).toContain('Reintentar');
  });
});

describe('transferenciaDeConduce (EM15)', () => {
  const rec = [{ id: 't1', salida_id: 'c1', estado: 'ofrecida' }];
  const ofr = [{ id: 't2', salida_id: 'c2', estado: 'ofrecida', a_nombre: 'Jonathan' }];
  it('quien recibe ve «Te ofrecieron este conduce» con el id para aceptar', () => {
    expect(transferenciaDeConduce('c1', rec, ofr, [])).toEqual({ ofrecidaA: null, recibidaId: 't1', aceptadaLocal: false });
  });
  it('quien ofrece ve a quién espera', () => {
    expect(transferenciaDeConduce('c2', rec, ofr, []).ofrecidaA).toBe('Jonathan');
  });
  it('si ya aceptó en el teléfono, «Transporta» pasa a ser yo y no se vuelve a ofrecer aceptar', () => {
    expect(transferenciaDeConduce('c1', rec, ofr, ['t1'])).toEqual({ ofrecidaA: null, recibidaId: null, aceptadaLocal: true });
  });
  it('otro conduce o estado resuelto: nada', () => {
    expect(transferenciaDeConduce('c9', rec, ofr, [])).toEqual({ ofrecidaA: null, recibidaId: null, aceptadaLocal: false });
    expect(transferenciaDeConduce('c1', [{ id: 't1', salida_id: 'c1', estado: 'aceptada' }], [], [])).toEqual({ ofrecidaA: null, recibidaId: null, aceptadaLocal: false });
  });
});
