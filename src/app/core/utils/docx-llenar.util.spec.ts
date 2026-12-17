import { zipSync, strToU8 } from 'fflate';
import { llenarDocx, contarHuecosDocx, textoPlanoDocx } from './docx-llenar.util';

// EJ6 — el Word original se llena hueco por hueco, en orden, sin tocar el resto.
function docx(cuerpo: string): Uint8Array {
  const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${cuerpo}</w:body></w:document>`;
  return zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8(xml) });
}
const p = (...runs: string[]) => `<w:p>${runs.map((t) => `<w:r><w:t>${t}</w:t></w:r>`).join('')}</w:p>`;

describe('llenarDocx (EJ6)', () => {
  it('cuenta los huecos y los llena en orden de aparición', async () => {
    const base = docx(p('Yo, ____ de nacionalidad ____ cédula ____'));
    expect(await contarHuecosDocx(base)).toBe(3);
    const lleno = await llenarDocx(base, ['Juan Pérez', 'haitiana', '001-0000000-1']);
    expect(await textoPlanoDocx(lleno)).toBe('Yo, Juan Pérez de nacionalidad haitiana cédula 001-0000000-1');
  });

  it('un valor vacío deja la raya (líneas de firma)', async () => {
    const base = docx(p('Firma: ____'));
    expect(await textoPlanoDocx(await llenarDocx(base, [null]))).toBe('Firma: ____');
    expect(await textoPlanoDocx(await llenarDocx(base, ['']))).toBe('Firma: ____');
  });

  it('un hueco partido en varias corridas se llena una sola vez', async () => {
    const base = docx(p('Nombre: __', '__', '__ fin'));
    expect(await contarHuecosDocx(base)).toBe(1);
    expect(await textoPlanoDocx(await llenarDocx(base, ['Ana']))).toBe('Nombre: Ana fin');
  });

  it('escapa los caracteres especiales del XML', async () => {
    const base = docx(p('Empresa ____'));
    expect(await textoPlanoDocx(await llenarDocx(base, ['A & B <SRL>']))).toBe('Empresa A & B <SRL>');
  });

  it('rechaza un archivo que no es Word', async () => {
    await expect(contarHuecosDocx(new Uint8Array([1, 2, 3]))).rejects.toThrow(/Word/);
  });
});
