import { generarEtiquetasPdf, contenidoQrEtiqueta, tamanoNombreMm, textosEtiqueta } from './carnet-pdf.util';
import type { PersonalObra } from '../models/personal-obra.model';

const persona = (o: Partial<PersonalObra> = {}): PersonalObra =>
  ({
    id: 'p1',
    nombre: 'Juan Carlos',
    apellido: 'Pérez Martínez',
    nacionalidad: 'dominicana',
    documento_numero: '001-0000000-1',
    carnet_numero: 'CSD-000009',
    cargo: { nombre: 'Albañil', codigo: 'ALB' },
    proyecto: { nombre: 'Torre Norte' },
    ...o,
  }) as unknown as PersonalObra;

async function texto(b: Blob): Promise<string> {
  return new TextDecoder('latin1').decode(await b.arrayBuffer());
}

describe('EJ5 — etiqueta 2×1', () => {
  it('el QR codifica SOLO el número, no una URL', () => {
    expect(contenidoQrEtiqueta('CSD-000009')).toBe('CSD-000009');
    expect(contenidoQrEtiqueta(null)).toBe('');
  });

  it('solo lleva nombre, obra, documento y código (nunca empresa/cargo/nacionalidad)', () => {
    const t = textosEtiqueta(persona());
    expect(Object.keys(t).sort()).toEqual(['codigo', 'documento', 'nombre', 'obra']);
    expect(JSON.stringify(t)).not.toMatch(/constructora|albañil|dominicana/i);
  });

  it('el nombre baja de tamaño según el largo', () => {
    expect(tamanoNombreMm('Ana Gil')).toBeGreaterThan(tamanoNombreMm('Juan Carlos Pérez Martínez de la Cruz'));
  });

  it('formato etiqueta: una página por persona y sin el texto «Constructora»', async () => {
    const blob = await generarEtiquetasPdf([persona(), persona({ id: 'p2' })], 'etiqueta');
    const t = await texto(blob);
    expect((t.match(/\/Type \/Page\b(?!s)/g) ?? []).length).toBe(2);
    expect(t).not.toMatch(/Constructora/i);
  });

  it('hoja carta: 1 hoja para 30 y 2 hojas cuando se pasa de 30 con casilla de inicio', async () => {
    const treinta = Array.from({ length: 30 }, (_, i) => persona({ id: `p${i}` }));
    const una = await texto(await generarEtiquetasPdf(treinta, 'etiquetas_carta'));
    expect((una.match(/\/Type \/Page\b(?!s)/g) ?? []).length).toBe(1);
    const dos = await texto(await generarEtiquetasPdf(treinta, 'etiquetas_carta', 5));
    expect((dos.match(/\/Type \/Page\b(?!s)/g) ?? []).length).toBe(2);
    expect(una).not.toMatch(/Constructora/i);
  });
});
