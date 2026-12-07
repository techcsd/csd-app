import { describe, expect, it } from 'vitest';
import { calcularSubtotal, emparejarProveedor, montosCuadran, normalizarProveedor } from './cotizacion-lectura';

const reng = (precio: number, cantidad = 1) => ({ descripcion: 'x', cantidad, unidad: null, precio });

describe('calcularSubtotal (EG2)', () => {
  it('usa el subtotal leído', () => {
    expect(calcularSubtotal({ subtotal: 101694.92, total: 120000.01, itbis: 18305.09, articulos: [] })).toBe(101694.92);
  });
  it('si falta, total − itbis (caso Endapa de las capturas)', () => {
    expect(calcularSubtotal({ subtotal: null, total: 120000.01, itbis: 18305.09, articulos: [] })).toBe(101694.92);
  });
  it('si tampoco hay total/itbis, suma de renglones (precio × cantidad)', () => {
    expect(calcularSubtotal({ subtotal: null, total: null, itbis: null, articulos: [reng(100, 2), reng(50)] })).toBe(250);
  });
  it('null si nada alcanza', () => {
    expect(calcularSubtotal({ subtotal: null, total: null, itbis: null, articulos: [] })).toBeNull();
  });
});

describe('montosCuadran (EG2)', () => {
  it('cuadran dentro de ±1', () => {
    expect(montosCuadran(101694.92, 18305.09, 120000.01)).toBe(true);
    expect(montosCuadran(100, 18, 118.9)).toBe(true);
  });
  it('no cuadran → avisar', () => {
    expect(montosCuadran(100, 18, 150)).toBe(false);
  });
  it('sin datos suficientes no se avisa', () => {
    expect(montosCuadran(null, 18, 118)).toBe(true);
    expect(montosCuadran(100, null, null)).toBe(true);
  });
});

describe('emparejarProveedor (EG3)', () => {
  const lista = [
    { id: '1', nombre: 'Endapa SRL', nombre_comercial: 'Endapa' },
    { id: '2', nombre: 'Tecno Plus S.A.', nombre_comercial: null },
    { id: '3', nombre: 'Tecno Plus', nombre_comercial: null },
  ];
  it('normaliza acentos, mayúsculas y sufijos legales', () => {
    expect(normalizarProveedor('ÉNDAPA, S.R.L.')).toBe('endapa');
  });
  it('empareja «Endapa» con el proveedor existente (no sugiere crear)', () => {
    expect(emparejarProveedor('Endapa', lista)?.id).toBe('1');
  });
  it('si hay más de un candidato NO adivina', () => {
    expect(emparejarProveedor('Tecno Plus', lista)).toBeNull();
  });
  it('sin match → null (solo texto)', () => {
    expect(emparejarProveedor('Otro Proveedor', lista)).toBeNull();
    expect(emparejarProveedor('', lista)).toBeNull();
  });
});
