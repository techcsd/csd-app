import { describe, it, expect } from 'vitest';
import { interpretarFrase } from './frase-recordatorio';

// Lunes 14-dic-2026, 10:00 hora local.
const AHORA = new Date(2026, 11, 14, 10, 0, 0);

describe('interpretarFrase (EK1g)', () => {
  it('mañana a las 8', () => {
    const r = interpretarFrase('Recuérdame mañana a las 8 llamar a Juan', AHORA)!;
    expect(r.texto).toBe('Llamar a Juan');
    expect(r.cuando.getDate()).toBe(15);
    expect(r.cuando.getHours()).toBe(8);
  });

  it('en 30 minutos', () => {
    const r = interpretarFrase('recuérdame en 30 minutos revisar la bitácora', AHORA)!;
    expect(r.cuando.getTime() - AHORA.getTime()).toBe(30 * 60_000);
    expect(r.texto).toBe('Revisar la bitácora');
  });

  it('en una hora', () => {
    const r = interpretarFrase('recuérdame en una hora firmar', AHORA)!;
    expect(r.cuando.getTime() - AHORA.getTime()).toBe(3_600_000);
  });

  it('a las 3 de la tarde, hoy', () => {
    const r = interpretarFrase('recuérdame hoy a las 3 de la tarde la reunión', AHORA)!;
    expect(r.cuando.getHours()).toBe(15);
    expect(r.cuando.getDate()).toBe(14);
  });

  it('solo hora que ya pasó → mañana', () => {
    const r = interpretarFrase('recuérdame a las 9 am pasar por el almacén', AHORA)!;
    expect(r.cuando.getDate()).toBe(15);
    expect(r.cuando.getHours()).toBe(9);
  });

  it('el viernes (hora por defecto 8)', () => {
    const r = interpretarFrase('recuérdame el viernes entregar el informe semanal', AHORA)!;
    expect(r.cuando.getDay()).toBe(5);
    expect(r.cuando.getHours()).toBe(8);
  });

  it('todos los días a las 7', () => {
    const r = interpretarFrase('recuérdame todos los días a las 7 am revisar combustible', AHORA)!;
    expect(r.repetir?.tipo).toBe('diaria');
    expect(r.cuando.getHours()).toBe(7);
  });

  it('sin fecha ni hora → null (que decida Compa)', () => {
    expect(interpretarFrase('recuérdame llamar a Juan', AHORA)).toBeNull();
  });

  it('hora inválida → null', () => {
    expect(interpretarFrase('recuérdame a las 27 algo', AHORA)).toBeNull();
  });
});
