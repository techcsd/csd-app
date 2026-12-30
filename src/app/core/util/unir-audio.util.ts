/**
 * La grabadora guarda la reunión en trozos de ≈5 min (m4a/AAC). Para reenviarla hace falta UN archivo:
 * los MP4 no se pueden pegar tal cual, así que se sacan los cuadros AAC de cada trozo y se escriben como
 * AAC con cabeceras ADTS, que sí se concatenan. Devuelve null si algún trozo no se puede leer (webm, MP4
 * fragmentado…): quien llama comparte entonces los trozos por separado.
 */
export function unirAudio(partes: ArrayBuffer[], extension: string): { blob: Blob; ext: string; mime: string } | null {
  if (!partes.length) return null;
  if (extension === 'mp3') return { blob: new Blob(partes, { type: 'audio/mpeg' }), ext: 'mp3', mime: 'audio/mpeg' };
  if (extension !== 'm4a' && extension !== 'mp4') return null;
  const trozos: Uint8Array<ArrayBuffer>[] = [];
  for (const p of partes) {
    const adts = aAdts(p);
    if (!adts) return null;
    trozos.push(adts);
  }
  return { blob: new Blob(trozos, { type: 'audio/aac' }), ext: 'aac', mime: 'audio/aac' };
}

interface Caja {
  tipo: string;
  ini: number; // primer byte del contenido
  fin: number;
}

function cajas(v: DataView, ini: number, fin: number): Caja[] {
  const r: Caja[] = [];
  let p = ini;
  while (p + 8 <= fin) {
    let tam = v.getUint32(p);
    const tipo = String.fromCharCode(v.getUint8(p + 4), v.getUint8(p + 5), v.getUint8(p + 6), v.getUint8(p + 7));
    let cab = 8;
    if (tam === 1) {
      tam = v.getUint32(p + 8) * 2 ** 32 + v.getUint32(p + 12);
      cab = 16;
    } else if (tam === 0) tam = fin - p;
    if (tam < cab || p + tam > fin) break;
    r.push({ tipo, ini: p + cab, fin: p + tam });
    p += tam;
  }
  return r;
}

/** Cuadros AAC de un m4a, cada uno con su cabecera ADTS. */
export function aAdts(buf: ArrayBuffer): Uint8Array<ArrayBuffer> | null {
  try {
    const v = new DataView(buf);
    const hija = (c: Caja, tipo: string) => cajas(v, c.ini, c.fin).find((x) => x.tipo === tipo);
    const moov = cajas(v, 0, buf.byteLength).find((c) => c.tipo === 'moov');
    if (!moov) return null;
    for (const trak of cajas(v, moov.ini, moov.fin).filter((c) => c.tipo === 'trak')) {
      const mdia = hija(trak, 'mdia');
      const minf = mdia && hija(mdia, 'minf');
      const stbl = minf && hija(minf, 'stbl');
      if (!stbl) continue;
      const stsd = hija(stbl, 'stsd');
      const stsz = hija(stbl, 'stsz');
      const stsc = hija(stbl, 'stsc');
      const stco = hija(stbl, 'stco');
      const co64 = hija(stbl, 'co64');
      if (!stsd || !stsz || !stsc || !(stco || co64)) continue;
      const asc = configAac(v, stsd);
      if (!asc) continue;

      const fijo = v.getUint32(stsz.ini + 4);
      const n = v.getUint32(stsz.ini + 8);
      if (!n) return null; // fragmentado: los cuadros no están en el índice
      const tam = (i: number) => fijo || v.getUint32(stsz.ini + 12 + 4 * i);
      const nChunks = v.getUint32((stco ?? co64)!.ini + 4);
      const chunk = (i: number) =>
        stco ? v.getUint32(stco.ini + 8 + 4 * i) : v.getUint32(co64!.ini + 8 + 8 * i) * 2 ** 32 + v.getUint32(co64!.ini + 12 + 8 * i);
      const mapa = Array.from({ length: v.getUint32(stsc.ini + 4) }, (_, i) => ({
        desde: v.getUint32(stsc.ini + 8 + 12 * i),
        porChunk: v.getUint32(stsc.ini + 12 + 12 * i),
      }));

      let total = 0;
      for (let i = 0; i < n; i++) total += tam(i) + 7;
      const out = new Uint8Array(total);
      const src = new Uint8Array(buf);
      let muestra = 0;
      let w = 0;
      for (let c = 0; c < nChunks && muestra < n; c++) {
        let porChunk = 0;
        for (const m of mapa) if (m.desde <= c + 1) porChunk = m.porChunk;
        let off = chunk(c);
        for (let k = 0; k < porChunk && muestra < n; k++, muestra++) {
          const largo = tam(muestra);
          if (off + largo > src.length) return null;
          const len = largo + 7;
          out.set(
            [
              0xff,
              0xf1,
              ((asc.tipo - 1) << 6) | (asc.frecuencia << 2) | (asc.canales >> 2),
              ((asc.canales & 3) << 6) | (len >> 11),
              (len >> 3) & 0xff,
              ((len & 7) << 5) | 0x1f,
              0xfc,
            ],
            w,
          );
          out.set(src.subarray(off, off + largo), w + 7);
          off += largo;
          w += len;
        }
      }
      return muestra === n ? out : null;
    }
    return null;
  } catch {
    return null; // archivo truncado o raro
  }
}

/** AudioSpecificConfig del `esds` dentro de la entrada `mp4a`. */
function configAac(v: DataView, stsd: Caja): { tipo: number; frecuencia: number; canales: number } | null {
  const mp4a = cajas(v, stsd.ini + 8, stsd.fin).find((c) => c.tipo === 'mp4a');
  if (!mp4a) return null;
  const esds = cajas(v, mp4a.ini + 28, mp4a.fin).find((c) => c.tipo === 'esds');
  if (!esds) return null;
  let p = esds.ini + 4;
  const descriptor = (tag: number): boolean => {
    if (p >= esds.fin || v.getUint8(p++) !== tag) return false;
    while (v.getUint8(p++) & 0x80); // longitud en base 128
    return true;
  };
  if (!descriptor(0x03)) return null;
  const banderas = v.getUint8(p + 2);
  p += 3;
  if (banderas & 0x80) p += 2;
  if (banderas & 0x40) p += 1 + v.getUint8(p);
  if (banderas & 0x20) p += 2;
  if (!descriptor(0x04)) return null;
  p += 13;
  if (!descriptor(0x05)) return null;
  const a = v.getUint16(p);
  const tipo = a >> 11;
  const frecuencia = (a >> 7) & 0x0f;
  const canales = (a >> 3) & 0x0f;
  // ADTS solo sabe de AAC Main/LC/SSR/LTP y frecuencias de la tabla.
  return tipo >= 1 && tipo <= 4 && frecuencia < 13 ? { tipo, frecuencia, canales } : null;
}

/** De un segundo del total al trozo que lo contiene y el desplazamiento dentro de él. */
export function ubicar(duraciones: number[], segundo: number): { indice: number; offset: number } {
  let acum = 0;
  for (let i = 0; i < duraciones.length; i++) {
    if (segundo < acum + duraciones[i] || i === duraciones.length - 1) return { indice: i, offset: Math.max(0, segundo - acum) };
    acum += duraciones[i];
  }
  return { indice: 0, offset: 0 };
}
