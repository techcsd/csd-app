import { esSinVehiculo } from './transferencia.util';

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
