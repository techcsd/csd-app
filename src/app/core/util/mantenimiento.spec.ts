import { describe, expect, it } from 'vitest';
import { cierreExigeLectura, estadoMantenimiento, objetivoValido, intervaloMantenimiento, proximoMantenimiento, umbralAviso } from './mantenimiento';

// EN2 — mismos casos que la web (PROMPT-180 F2.7).
describe('umbral de aviso de mantenimiento', () => {
  it('km: 20 % del intervalo, mínimo 100, tope de configuración', () => {
    expect(umbralAviso(300, 'km')).toBe(100);
    expect(umbralAviso(5000, 'km')).toBe(500);
    expect(umbralAviso(1000, 'km')).toBe(200);
    expect(umbralAviso(5000, 'km', { km: 800, horas: 25 })).toBe(800);
  });
  it('horas: 20 %, mínimo 5, tope de configuración', () => {
    expect(umbralAviso(250, 'horas')).toBe(25);
    expect(umbralAviso(10, 'horas')).toBe(5);
    expect(umbralAviso(100, 'horas')).toBe(20);
  });
});

describe('próximo mantenimiento', () => {
  const loncin = { km_ultimo_mantenimiento: 356, intervalo_mantenimiento_km: 300 };

  it('intervalo 300: avisa a 100, no a 171', () => {
    expect(estadoMantenimiento(loncin, 485)?.estado).toBe('ok'); // faltan 171
    expect(estadoMantenimiento(loncin, 556)).toEqual({ estado: 'pre_cita', faltan: 100, proximo: 656 });
    expect(estadoMantenimiento(loncin, 656)?.estado).toBe('vencido');
  });
  it('el objetivo anotado (956) manda sobre el intervalo (656)', () => {
    expect(proximoMantenimiento({ ...loncin, proximo_objetivo: 956 })).toBe(956);
  });
  it('máquina por horas usa el intervalo en horas (250 por defecto), no el de km', () => {
    const manitou = { medida_uso: 'horas', km_ultimo_mantenimiento: 1000, intervalo_mantenimiento_km: 5000, intervalo_mantenimiento_horas: null };
    expect(intervaloMantenimiento(manitou)).toBe(250);
    expect(estadoMantenimiento(manitou, 1162)).toEqual({ estado: 'ok', faltan: 88, proximo: 1250 });
  });
  it('sin último mantenimiento o sin lectura no calcula', () => {
    expect(estadoMantenimiento({ km_ultimo_mantenimiento: null }, 100)).toBeNull();
    expect(estadoMantenimiento(loncin, null)).toBeNull();
  });
});

describe('cierre de mantenimiento', () => {
  it('exige lectura en preventivo, con preventivo incluido o sin ficha', () => {
    expect(cierreExigeLectura({ tipo: 'preventivo' })).toBe(true);
    expect(cierreExigeLectura({ tipo: 'falla', incluye_preventivo: true })).toBe(true);
    expect(cierreExigeLectura(null)).toBe(true);
    expect(cierreExigeLectura({ tipo: 'tintado' })).toBe(false);
  });
  it('el próximo anotado debe ser mayor que la lectura del trabajo', () => {
    expect(objetivoValido(null, 100)).toBe(true);
    expect(objetivoValido(956, 356)).toBe(true);
    expect(objetivoValido(356, 356)).toBe(false);
  });
});
