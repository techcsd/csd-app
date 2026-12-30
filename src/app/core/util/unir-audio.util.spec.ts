import { describe, expect, it } from 'vitest';
import { aAdts, ubicar, unirAudio } from './unir-audio.util';

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const caja = (tipo: string, ...partes: number[][]): number[] => {
  const cuerpo = partes.flat();
  return [...u32(cuerpo.length + 8), ...[...tipo].map((c) => c.charCodeAt(0)), ...cuerpo];
};

/** M4A mínimo: AAC-LC, 16 kHz (índice 8), mono, con los cuadros dados repartidos 2 por chunk. */
function m4a(cuadros: number[][]): ArrayBuffer {
  const asc = [(2 << 3) | (8 >> 1), ((8 & 1) << 7) | (1 << 3)];
  const dsi = [0x05, 2, ...asc];
  const dcd = [0x04, 13 + dsi.length, 0x40, 0x15, 0, 0, 0, ...u32(0), ...u32(0), ...dsi];
  const es = [0x03, 3 + dcd.length, 0, 1, 0, ...dcd];
  const mp4a = caja('mp4a', new Array(28).fill(0), caja('esds', u32(0), es));
  const ftyp = caja('ftyp', u32(0), u32(0));
  const mdat = caja('mdat', cuadros.flat());
  const base = ftyp.length + 8;
  const offsets: number[] = [];
  let p = base;
  cuadros.forEach((c, i) => {
    if (i % 2 === 0) offsets.push(p);
    p += c.length;
  });
  const stbl = caja(
    'stbl',
    caja('stsd', u32(0), u32(1), mp4a),
    caja('stsz', u32(0), u32(0), u32(cuadros.length), ...cuadros.map((c) => u32(c.length))),
    caja('stsc', u32(0), u32(1), u32(1), u32(2), u32(1)),
    caja('stco', u32(0), u32(offsets.length), ...offsets.map(u32)),
  );
  const moov = caja('moov', caja('trak', caja('mdia', caja('minf', stbl))));
  return new Uint8Array([...ftyp, ...mdat, ...moov]).buffer;
}

describe('unirAudio', () => {
  it('saca cada cuadro AAC con su cabecera ADTS', () => {
    const out = aAdts(m4a([[1, 2, 3], [4, 5], [6]]))!;
    expect(out.length).toBe(3 + 2 + 1 + 3 * 7);
    expect([...out.subarray(0, 10)]).toEqual([0xff, 0xf1, 0x60, 0x40, 0x01, 0x5f, 0xfc, 1, 2, 3]);
    expect([...out.subarray(out.length - 1)]).toEqual([6]);
  });

  it('une varios trozos en un solo .aac', () => {
    const r = unirAudio([m4a([[1, 2]]), m4a([[3]])], 'm4a')!;
    expect(r.ext).toBe('aac');
    expect(r.blob.size).toBe(2 + 1 + 2 * 7);
  });

  it('si un trozo no se puede leer, no inventa un archivo a medias', () => {
    expect(unirAudio([m4a([[1]]), new Uint8Array([9, 9, 9]).buffer], 'm4a')).toBeNull();
    expect(unirAudio([m4a([[1]])], 'webm')).toBeNull();
  });

  it('ubica un segundo del total dentro de su trozo', () => {
    expect(ubicar([300, 300, 40], 0)).toEqual({ indice: 0, offset: 0 });
    expect(ubicar([300, 300, 40], 610)).toEqual({ indice: 2, offset: 10 });
    expect(ubicar([300, 300, 40], 999)).toEqual({ indice: 2, offset: 399 });
  });
});
