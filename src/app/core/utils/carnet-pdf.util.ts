// CE5/EI3b/EI9 — PDF del carnet de personal de obra.
//  · `carta` (por defecto): UNA hoja carta con frente y dorso a tamaño REAL (CR80,
//    85.60 × 53.98 mm) y línea de corte → se imprime en cualquier impresora y se recorta.
//  · `cr80`: 2 páginas CR80 (frente/dorso) para impresoras de carnets.
// EI3b — sin banda azul "Constructora SD": solo la parte blanca con los datos y un QR
// más grande. El QR usa la MISMA URL pública de verificación que la web (`/verificar/<carnet>`).
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { PersonalObra, NACIONALIDAD_LABEL } from '../models/personal-obra.model';

const NAVY: [number, number, number] = [30, 58, 95];
const ORANGE: [number, number, number] = [249, 115, 22];
const INK: [number, number, number] = [24, 24, 27];
const MUTED: [number, number, number] = [120, 120, 130];
const LINE: [number, number, number] = [190, 190, 195];

const CARD_W = 85.6;
const CARD_H = 53.98;
const LETTER_W = 215.9;
const LETTER_H = 279.4;

/** EJ5 — `etiqueta` = 51×25 mm (2×1 pulg.) para impresora de etiquetas; `etiquetas_carta` = hoja carta 3×10. */
export type CarnetFormato = 'carta' | 'cr80' | 'etiqueta' | 'etiquetas_carta';

export const ETIQUETA_W = 51;
export const ETIQUETA_H = 25;
export const ETIQUETAS_POR_HOJA = 30;

/** EJ5 — lo que codifica el QR de la etiqueta: SOLO el número (no abre ninguna página de la empresa). */
export function contenidoQrEtiqueta(carnet: string | null | undefined): string {
  return (carnet ?? '').trim();
}

/** EJ5 — tamaño del nombre (mm) según el largo, para que quepa en 2 líneas. */
export function tamanoNombreMm(nombre: string): number {
  const n = nombre.trim().length;
  if (n <= 16) return 3.2;
  if (n <= 24) return 2.9;
  if (n <= 32) return 2.6;
  return 2.4;
}

/** EJ5 — los ÚNICOS textos de la etiqueta. Nunca la empresa, cargo, nacionalidad ni foto. */
export function textosEtiqueta(p: PersonalObra): { nombre: string; obra: string; documento: string; codigo: string } {
  return {
    nombre: `${p.nombre ?? ''} ${p.apellido ?? ''}`.trim(),
    obra: p.proyecto?.nombre ?? '',
    documento: p.documento_numero ?? '',
    codigo: p.carnet_numero ?? '',
  };
}

/** Descarga un asset/URL y lo devuelve como data URL (para jsPDF.addImage). */
async function toDataUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('read'));
      r.onload = () => resolve(String(r.result));
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Iniciales (máx. 2) a partir del nombre + apellido. */
function iniciales(p: PersonalObra): string {
  const parts = `${p.nombre ?? ''} ${p.apellido ?? ''}`.trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? '').concat(parts[1]?.[0] ?? '').toUpperCase() || '—';
}

export interface CarnetPdfOpts {
  /** URL (firmada) de la foto de la persona; si falta, se dibujan iniciales. */
  fotoUrl?: string | null;
  /** URL pública de verificación (QR). `${origin}/verificar/<carnet>`. */
  verifyUrl: string;
  /** Teléfono de la empresa para el dorso. Sin teléfono configurado no se imprime ninguno. */
  telefono?: string;
  /** EI9 — `carta` (1 hoja, frente + dorso + línea de corte) o `cr80` (2 páginas). */
  formato?: CarnetFormato;
  /** EJ5 — casilla de inicio (1–30) en `etiquetas_carta`, para reaprovechar una hoja usada. */
  inicioHoja?: number;
}

interface Assets {
  foto: string | null;
  qr: string | null;
}

/**
 * Genera el PDF del carnet. Devuelve el Blob listo para compartir/imprimir.
 * Todo local (offline-friendly): jsPDF + qrcode en el bundle.
 */
export async function generarCarnetPdf(p: PersonalObra, opts: CarnetPdfOpts): Promise<Blob> {
  const formato: CarnetFormato = opts.formato ?? 'carta';
  if (formato === 'etiqueta' || formato === 'etiquetas_carta') {
    return generarEtiquetasPdf([p], formato, opts.inicioHoja ?? 1);
  }
  const telefono = opts.telefono?.trim() || '';
  const [foto, qr] = await Promise.all([
    toDataUrl(opts.fotoUrl),
    QRCode.toDataURL(opts.verifyUrl, { width: 400, margin: 0 }).catch(() => null),
  ]);
  const assets: Assets = { foto, qr };

  if (formato === 'cr80') {
    const pdf = new jsPDF({ unit: 'mm', format: [CARD_W, CARD_H], orientation: 'landscape' });
    dibujarFrente(pdf, p, assets, 0, 0);
    pdf.addPage([CARD_W, CARD_H], 'landscape');
    dibujarDorso(pdf, p, assets, telefono, 0, 0);
    return pdf.output('blob');
  }

  // Carta: frente arriba, dorso abajo, centrados, a tamaño real, con guía de corte.
  const pdf = new jsPDF({ unit: 'mm', format: [LETTER_W, LETTER_H], orientation: 'portrait' });
  const x = (LETTER_W - CARD_W) / 2;
  const yFrente = 38;
  const yDorso = yFrente + CARD_H + 26;

  pdf.setTextColor(...MUTED);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text('Carnet de personal de obra', LETTER_W / 2, 20, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text('Imprime al 100 % (sin ajustar a la página) y recorta por la línea punteada.', LETTER_W / 2, 25, { align: 'center' });

  rotulo(pdf, 'FRENTE', x, yFrente - 3);
  dibujarFrente(pdf, p, assets, x, yFrente);
  marcoCorte(pdf, x, yFrente);

  rotulo(pdf, 'DORSO', x, yDorso - 3);
  dibujarDorso(pdf, p, assets, telefono, x, yDorso);
  marcoCorte(pdf, x, yDorso);

  return pdf.output('blob');
}

function rotulo(pdf: jsPDF, txt: string, x: number, y: number): void {
  pdf.setTextColor(...MUTED);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text(txt, x, y);
}

/** Línea de corte punteada alrededor de la tarjeta (con 1.5 mm de holgura). */
function marcoCorte(pdf: jsPDF, x: number, y: number): void {
  const g = 1.5;
  pdf.setDrawColor(...LINE);
  pdf.setLineWidth(0.2);
  pdf.setLineDashPattern([1.2, 1.2], 0);
  pdf.rect(x - g, y - g, CARD_W + g * 2, CARD_H + g * 2, 'S');
  pdf.setLineDashPattern([], 0);
}

function dibujarFrente(pdf: jsPDF, p: PersonalObra, a: Assets, ox: number, oy: number): void {
  // Fondo blanco + borde fino (la tarjeta es solo la parte blanca, sin banda).
  pdf.setFillColor(255, 255, 255);
  pdf.rect(ox, oy, CARD_W, CARD_H, 'F');
  pdf.setDrawColor(...LINE);
  pdf.setLineWidth(0.15);
  pdf.rect(ox, oy, CARD_W, CARD_H, 'S');

  // Foto / iniciales (3:4)
  const fx = ox + 4, fy = oy + 4, fw = 22, fh = 29;
  if (a.foto) {
    try {
      pdf.addImage(a.foto, 'JPEG', fx, fy, fw, fh);
    } catch {
      dibujarIniciales(pdf, p, fx, fy, fw, fh);
    }
  } else {
    dibujarIniciales(pdf, p, fx, fy, fw, fh);
  }

  // Datos
  const ix = ox + 30;
  const anchoNombre = CARD_W - 30 - 4;
  pdf.setTextColor(...INK);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  const nombre = `${p.nombre ?? ''} ${p.apellido ?? ''}`.trim();
  const lineasNombre = (pdf.splitTextToSize(nombre, anchoNombre) as string[]).slice(0, 2);
  pdf.text(lineasNombre, ix, oy + 8);
  let y = oy + 8 + lineasNombre.length * 4 + 1.5;

  const row = (label: string, value: string): void => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6);
    pdf.setTextColor(...MUTED);
    pdf.text(label, ix, y);
    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    const l = (pdf.splitTextToSize(value || '—', CARD_W - 30 - 15 - 3) as string[]).slice(0, 2);
    pdf.text(l, ix + 15, y);
    y += l.length > 1 ? 7.4 : 4.2;
  };
  row('Cargo:', p.cargo ? `${p.cargo.nombre} · ${p.cargo.codigo}` : '—');
  row('Obra:', p.proyecto?.nombre ?? '—');
  row('Nacionalidad:', NACIONALIDAD_LABEL[p.nacionalidad] ?? p.nacionalidad);
  row('Documento:', p.documento_numero ?? '—');

  // Pie: número de carnet (bajo la foto) + QR grande abajo a la derecha.
  pdf.setTextColor(...ORANGE);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text(p.carnet_numero ?? 'SIN CARNET', ox + 4, oy + 40);
  pdf.setTextColor(...MUTED);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5);
  pdf.text('Verifica escaneando el código', ox + 4, oy + 44);
  if (a.qr) {
    try { pdf.addImage(a.qr, 'PNG', ox + CARD_W - 23.5, oy + CARD_H - 23.5, 20, 20); } catch { /* sin QR */ }
  }
}

function dibujarDorso(pdf: jsPDF, p: PersonalObra, a: Assets, telefono: string, ox: number, oy: number): void {
  pdf.setFillColor(255, 255, 255);
  pdf.rect(ox, oy, CARD_W, CARD_H, 'F');
  pdf.setDrawColor(...LINE);
  pdf.setLineWidth(0.15);
  pdf.rect(ox, oy, CARD_W, CARD_H, 'S');
  if (a.qr) {
    try { pdf.addImage(a.qr, 'PNG', ox + (CARD_W - 26) / 2, oy + 5, 26, 26); } catch { /* sin QR */ }
  }
  pdf.setTextColor(...ORANGE);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text(p.carnet_numero ?? '', ox + CARD_W / 2, oy + 36, { align: 'center' });
  pdf.setTextColor(...INK);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.4);
  // Sin teléfono configurado no se imprime ninguno inventado.
  const aviso = telefono
    ? `Este carnet es propiedad de Constructora SD. Si lo encuentras, llama al ${telefono}.`
    : 'Este carnet es propiedad de Constructora SD. Si lo encuentras, devuélvelo a la empresa.';
  pdf.text(pdf.splitTextToSize(aviso, CARD_W - 12) as string[], ox + CARD_W / 2, oy + 41.5, { align: 'center' });
  pdf.setTextColor(...MUTED);
  pdf.setFontSize(5);
  pdf.text('Válido mientras el portador esté activo en la obra.', ox + CARD_W / 2, oy + 49.5, { align: 'center' });
}

function dibujarIniciales(pdf: jsPDF, p: PersonalObra, x: number, y: number, w: number, h: number): void {
  pdf.setFillColor(...NAVY);
  pdf.rect(x, y, w, h, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.text(iniciales(p), x + w / 2, y + h / 2 + 3.5, { align: 'center' });
}

// ── EJ5 — etiqueta simple 2×1 (sin «Constructora SD», sin logo, sin foto, sin dorso) ──────────

/**
 * PDF de etiquetas del personal de obra. Blanco y negro. El QR lleva solo el número
 * `CSD-######`: escaneado en la calle no abre nada. `etiqueta` = una página 51×25 mm por
 * persona; `etiquetas_carta` = carta con rejilla 3×10 (la hoja sigue si hay más de 30).
 */
export async function generarEtiquetasPdf(
  personas: PersonalObra[],
  formato: 'etiqueta' | 'etiquetas_carta',
  inicioHoja = 1,
): Promise<Blob> {
  const qrs = await Promise.all(
    personas.map((p) => QRCode.toDataURL(contenidoQrEtiqueta(p.carnet_numero) || ' ', { width: 300, margin: 0 }).catch(() => null)),
  );
  if (formato === 'etiqueta') {
    const pdf = new jsPDF({ unit: 'mm', format: [ETIQUETA_W, ETIQUETA_H], orientation: 'landscape' });
    personas.forEach((p, i) => {
      if (i > 0) pdf.addPage([ETIQUETA_W, ETIQUETA_H], 'landscape');
      dibujarEtiqueta(pdf, p, qrs[i], 0, 0);
    });
    return pdf.output('blob');
  }
  // Carta 215,9 × 279,4: rejilla 3 × 51 = 153 mm (margen lateral 31,45) y 10 × 25 = 250 mm (margen 14,7).
  const pdf = new jsPDF({ unit: 'mm', format: [LETTER_W, LETTER_H], orientation: 'portrait' });
  const saltar = Math.min(Math.max(Math.floor(inicioHoja) || 1, 1), ETIQUETAS_POR_HOJA) - 1;
  const total = saltar + personas.length;
  for (let k = 0; k < total; k++) {
    if (k > 0 && k % ETIQUETAS_POR_HOJA === 0) pdf.addPage([LETTER_W, LETTER_H], 'portrait');
    if (k < saltar) continue;
    const celda = k % ETIQUETAS_POR_HOJA;
    const ox = 31.45 + (celda % 3) * ETIQUETA_W;
    const oy = 14.7 + Math.floor(celda / 3) * ETIQUETA_H;
    dibujarEtiqueta(pdf, personas[k - saltar], qrs[k - saltar], ox, oy);
  }
  return pdf.output('blob');
}

const MM_A_PT = 72 / 25.4;

function dibujarEtiqueta(pdf: jsPDF, p: PersonalObra, qr: string | null, ox: number, oy: number): void {
  const t = textosEtiqueta(p);
  pdf.setTextColor(0, 0, 0);
  if (qr) {
    try { pdf.addImage(qr, 'PNG', ox + 2, oy + 2, 21, 21); } catch { /* sin QR */ }
  }
  const tx = ox + 2 + 21 + 1.6;
  const ancho = ETIQUETA_W - 2 - (tx - ox);

  // Nombre: baja de tamaño hasta que quepa en 2 líneas.
  pdf.setFont('helvetica', 'bold');
  let mm = tamanoNombreMm(t.nombre);
  let lineas = pdf.setFontSize(mm * MM_A_PT).splitTextToSize(t.nombre, ancho) as string[];
  while (lineas.length > 2 && mm > 1.9) {
    mm -= 0.2;
    lineas = pdf.setFontSize(mm * MM_A_PT).splitTextToSize(t.nombre, ancho) as string[];
  }
  lineas = lineas.slice(0, 2);
  const hNombre = lineas.length * mm * 1.1;
  let y = oy + 3.6;
  pdf.text(lineas, tx, y, { baseline: 'top' });
  y += hNombre + 1;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(2.1 * MM_A_PT);
  const una = (txt: string): void => {
    const l = (pdf.splitTextToSize(txt || '—', ancho) as string[])[0] ?? '';
    pdf.text(l, tx, y, { baseline: 'top' });
    y += 2.7;
  };
  una(t.obra);
  una(t.documento);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(2.8 * MM_A_PT);
  pdf.text(t.codigo || 'SIN CARNET', tx, y + 0.6, { baseline: 'top' });
}
