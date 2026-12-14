import { generarCarnetPdf } from './carnet-pdf.util';
import { PersonalObra } from '../models/personal-obra.model';

// EI9 — el PDF del carnet en carta es UNA hoja; en CR80 son 2 páginas (frente/dorso).
async function paginas(blob: Blob): Promise<number> {
  const txt = new TextDecoder('latin1').decode(await blob.arrayBuffer());
  return (txt.match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
}

const p = {
  id: 'x', nombre: 'Mesie', apellido: 'Bonjour', nacionalidad: 'haitiano', carnet_numero: 'CSD-000123',
  documento_numero: '001-0000000-1', cargo: { nombre: 'Varillero', codigo: 'V1' }, proyecto: { nombre: 'Obra' },
} as unknown as PersonalObra;

describe('generarCarnetPdf — EI9', () => {
  it('carta: 1 página', async () => {
    expect(await paginas(await generarCarnetPdf(p, { verifyUrl: 'https://sgcconstructorasd.com/verificar/CSD-000123' }))).toBe(1);
  });
  it('cr80: 2 páginas', async () => {
    expect(await paginas(await generarCarnetPdf(p, { verifyUrl: 'https://sgcconstructorasd.com/verificar/CSD-000123', formato: 'cr80' }))).toBe(2);
  });
});
