import { describe, expect, it } from 'vitest';
import { armarRespuesta, citaYResto, resumenMensaje } from './respuesta';

describe('respuesta en el hilo (EM7)', () => {
  const orig = { contenido: 'Mañana llega el camión\nde las 8', tipo: 'texto', archivo_mime: null, archivo_nombre: null, autor_nombre: 'Raykler Peña' };

  it('arma la cita en la primera línea y el texto debajo', () => {
    const t = armarRespuesta(orig, 'Ok, lo recibo');
    expect(t).toBe('> Raykler Peña: Mañana llega el camión de las 8\nOk, lo recibo');
    expect(citaYResto(t)).toEqual({ cita: 'Raykler Peña: Mañana llega el camión de las 8', resto: 'Ok, lo recibo' });
  });
  it('un texto normal no tiene cita', () => {
    expect(citaYResto('hola')).toEqual({ cita: null, resto: 'hola' });
    expect(citaYResto('> sin salto')).toEqual({ cita: null, resto: '> sin salto' });
  });
  it('resume por tipo cuando no hay texto y recorta lo largo', () => {
    expect(resumenMensaje({ contenido: null, tipo: 'audio', archivo_mime: 'audio/webm', archivo_nombre: null })).toBe('Nota de voz');
    expect(resumenMensaje({ contenido: null, tipo: 'texto', archivo_mime: 'image/jpeg', archivo_nombre: 'a.jpg' })).toBe('Foto');
    expect(resumenMensaje({ contenido: 'x'.repeat(200), tipo: 'texto', archivo_mime: null, archivo_nombre: null }).length).toBe(90);
  });
});
