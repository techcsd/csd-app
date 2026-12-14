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

export type CarnetFormato = 'carta' | 'cr80';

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
