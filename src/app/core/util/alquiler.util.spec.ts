import { describe, expect, it } from 'vitest';
import { AlquilerReporteForm } from '../models/alquiler.model';
import { fmtHoras, horometroPropuesto, resumenDia, rutaPermitidaExterno, rutaTalonario, sumarDias, validarReporte } from './alquiler.util';

const base: AlquilerReporteForm = {
  contratoId: 'c1', fecha: '2026-12-22', horaInicio: '07:00', horaFin: '16:30', almuerzoMin: 60,
  horometroInicio: 100, horometroFin: 107.5, queHizo: 'Excavación', talonarioNumero: '123', galones: null, motivoExceso: '',
};
const opts = { hoy: '2026-12-22', desdeContrato: '2026-12-01' };

describe('alquiler.util', () => {
  it('resume horómetro y reloj como la maqueta (7.5 h · 8.5 h)', () => {
    const r = resumenDia(base);
    expect(r.horasHorometro).toBe(7.5);
    expect(r.horasReloj).toBe(8.5);
    expect(fmtHoras(r.horasHorometro)).toBe('7.5');
  });
  it('no calcula si falta un dato', () => {
    expect(resumenDia({ ...base, horometroFin: null }).horasHorometro).toBeNull();
    expect(resumenDia({ ...base, horaFin: '06:00' }).horasReloj).toBeNull();
  });
  it('acepta un reporte válido', () => expect(validarReporte(base, opts)).toBeNull());
  it('rechaza el futuro y más de 7 días atrás', () => {
    expect(validarReporte({ ...base, fecha: '2026-12-23' }, opts)?.campo).toBe('fecha');
    expect(validarReporte({ ...base, fecha: '2026-12-14' }, opts)?.campo).toBe('fecha');
    expect(validarReporte({ ...base, fecha: '2026-12-15' }, opts)).toBeNull();
    expect(validarReporte({ ...base, fecha: '2026-12-14' }, { ...opts, sinTope: true })).toBeNull();
  });
  it('rechaza antes del inicio del contrato', () => {
    expect(validarReporte({ ...base, fecha: '2026-12-20' }, { hoy: '2026-12-22', desdeContrato: '2026-12-21' })?.campo).toBe('fecha');
  });
  it('final menor al inicial y fin antes del inicio', () => {
    expect(validarReporte({ ...base, horometroFin: 99 }, opts)?.campo).toBe('horometro_fin');
    expect(validarReporte({ ...base, horaFin: '06:30' }, opts)?.campo).toBe('hora_fin');
  });
  it('más de 16 h pide motivo', () => {
    const f = { ...base, horometroFin: 120 };
    expect(validarReporte(f, opts)?.campo).toBe('motivo_exceso');
    expect(validarReporte({ ...f, motivoExceso: 'Turno doble' }, opts)).toBeNull();
  });
  it('horómetros y qué hizo son obligatorios', () => {
    expect(validarReporte({ ...base, horometroInicio: null }, opts)?.campo).toBe('horometro_inicio');
    expect(validarReporte({ ...base, queHizo: ' ' }, opts)?.campo).toBe('que_hizo');
  });
  it('propone el final del día anterior o el de entrega', () => {
    expect(horometroPropuesto({ ultimo_horometro: 107.5, horometro_entrega: 100 })).toBe(107.5);
    expect(horometroPropuesto({ ultimo_horometro: null, horometro_entrega: 100 })).toBe(100);
  });
  it('suma días y arma la ruta del talonario', () => {
    expect(sumarDias('2026-12-01', -1)).toBe('2026-11-30');
    expect(rutaTalonario('c1', '2026-12-22', 'u1')).toBe('c1/2026-12-22/talonario-u1.jpg');
  });
  it('el externo solo abre /alquiler (y auth/actualizar/403)', () => {
    for (const ok of ['/alquiler', '/alquiler/abc', '/alquiler?id=1', '/auth/login', '/actualizar', '/403']) {
      expect(rutaPermitidaExterno(ok)).toBe(true);
    }
    for (const no of ['/home', '/mensajes', '/mi-agente', '/calendario', '/compa', '/transporte', '/perfil', '/alquileres']) {
      expect(rutaPermitidaExterno(no)).toBe(false);
    }
  });
});

import { horasDelDia, lecturaCreible, momentoSugerido, MOMENTOS_LECTURA } from './alquiler.util';
describe('EM10f lectura por foto', () => {
  it('motivos: inicio, comida, pausa, volví, fin', () => {
    expect(MOMENTOS_LECTURA.map((m) => m.id)).toEqual(['inicio_dia', 'pausa_comida', 'pausa', 'reanudar', 'fin_jornada']);
  });
  it('sugiere el siguiente motivo', () => {
    expect(momentoSugerido(null)).toBe('inicio_dia');
    expect(momentoSugerido('inicio_dia')).toBe('fin_jornada');
    expect(momentoSugerido('pausa_comida')).toBe('reanudar');
    expect(momentoSugerido('reanudar')).toBe('fin_jornada');
  });
  it('horas del día = mayor − menor lectura', () => {
    expect(horasDelDia([])).toBeNull();
    expect(horasDelDia([{ horometro: 100 }])).toBe(0);
    expect(horasDelDia([{ horometro: 100 }, { horometro: 104.3 }, { horometro: 108.2 }])).toBe(8.2);
  });
  it('solo ofrece llena una lectura creíble', () => {
    expect(lecturaCreible(120.5, 0.9, 118)).toBe(true);
    expect(lecturaCreible(120.5, 0.3, 118)).toBe(false);
    expect(lecturaCreible(null, 0.9, 118)).toBe(false);
    expect(lecturaCreible(100, 0.9, 118)).toBe(false);
  });
});
