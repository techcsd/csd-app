import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { RequisicionAvanceItem, RequisicionDetalle, requisicionCodigo } from '../models/inventario.model';
import { formatFecha, formatFechaHumana } from '../util/fecha';

/**
 * EF6 (PROMPT-165 F2) — «Compartir PDF» de la requisición. Mismo contenido que la hoja de la web:
 * folio, obra, solicitante, fechas, urgencia, estado, renglones (código, artículo, solicitado,
 * despachado, pendiente, unidad, talla), observaciones y líneas de firma Solicitante / Aprobó / Recibió.
 * Mismo patrón que OrdenTrabajoPdfService (jsPDF self-contained + share sheet nativo o descarga web).
 * Sin dependencias nuevas.
 */
@Injectable({ providedIn: 'root' })
export class RequisicionPdfService {
  private readonly M = 14; // margen mm
  private readonly PW = 210; // A4 ancho
  private readonly PH = 297; // A4 alto

  /** Despachado/pendiente por renglón: por `item_id`, y si no, por artículo+talla / descripción. */
  private avanceDe(it: RequisicionDetalle['items'][number], avance: RequisicionAvanceItem[]): RequisicionAvanceItem | null {
    return (
      avance.find((a) => a.item_id && a.item_id === it.id) ??
      avance.find((a) => (it.articulo_id ? a.articulo_id === it.articulo_id : a.descripcion === it.descripcion) && (a.talla ?? null) === (it.talla ?? null)) ??
      null
    );
  }

  build(r: RequisicionDetalle, avance: RequisicionAvanceItem[], estadoTexto: string): jsPDF {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    let y = this.M;

    // ── Encabezado ──
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Constructora Scheker & Domínguez', this.M, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    y += 6;
    doc.text(`Requisición ${requisicionCodigo(r.folio)}`, this.M, y);
    doc.setFontSize(9);
    doc.text(`Fecha: ${formatFecha(r.created_at)}`, this.PW - this.M, this.M, { align: 'right' });
    y += 3;
    doc.setLineWidth(0.5);
    doc.line(this.M, y, this.PW - this.M, y);
    y += 7;

    // ── Datos (2 columnas) ──
    const rows: [string, string][] = [
      ['Obra', r.proyecto_nombre || '—'],
      ['Solicitante', r.solicitante_nombre || '—'],
      ['Fecha de solicitud', formatFecha(r.created_at)],
      ['Fecha de necesidad', r.fecha_necesidad ? formatFecha(r.fecha_necesidad) : '—'],
      ['Urgencia', r.urgencia === 'urgente' ? 'Urgente' : 'Normal'],
      ['Estado', estadoTexto || r.estado],
      ['Atendida por', r.atendido_por_nombre || '—'],
      ['Atendida el', r.atendido_en ? formatFechaHumana(r.atendido_en) : '—'],
    ];
    doc.setFontSize(9);
    const colW = (this.PW - this.M * 2) / 2;
    for (let i = 0; i < rows.length; i += 2) {
      this.kv(doc, this.M, y, rows[i][0], rows[i][1], colW - 4);
      this.kv(doc, this.M + colW, y, rows[i + 1][0], rows[i + 1][1], colW - 4);
      y += 11;
    }
    y += 2;

    // ── Renglones (se repite el encabezado de columnas al saltar de página) ──
    const cols = [
      { t: 'Código', x: this.M, w: 24 },
      { t: 'Artículo', x: this.M + 24, w: 66 },
      { t: 'Solic.', x: this.M + 92, w: 18, right: true },
      { t: 'Desp.', x: this.M + 112, w: 18, right: true },
      { t: 'Pend.', x: this.M + 132, w: 18, right: true },
      { t: 'Unidad', x: this.M + 154, w: 16 },
      { t: 'Talla', x: this.M + 172, w: 10 },
    ];
    const cabecera = (): void => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setFillColor(235, 235, 235);
      doc.rect(this.M, y - 4, this.PW - this.M * 2, 6, 'F');
      for (const c of cols) doc.text(c.t, c.right ? c.x + c.w : c.x, y, c.right ? { align: 'right' } : undefined);
      y += 6;
    };
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Renglones', this.M, y);
    y += 6;
    cabecera();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    for (const it of r.items) {
      const av = this.avanceDe(it, avance);
      const desc = doc.splitTextToSize(it.descripcion || '—', cols[1].w - 2) as string[];
      const alto = Math.max(1, desc.length) * 4 + 2;
      if (y + alto > this.PH - this.M - 50) {
        doc.addPage();
        y = this.M + 4;
        cabecera();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
      }
      doc.text(it.codigo || '—', cols[0].x, y);
      doc.text(desc, cols[1].x, y);
      doc.text(this.num(it.cantidad), cols[2].x + cols[2].w, y, { align: 'right' });
      doc.text(av ? this.num(av.despachado ?? 0) : '—', cols[3].x + cols[3].w, y, { align: 'right' });
      doc.text(av ? this.num(av.pendiente ?? 0) : '—', cols[4].x + cols[4].w, y, { align: 'right' });
      doc.text(it.unidad || '—', cols[5].x, y);
      doc.text(it.talla || '—', cols[6].x, y);
      y += alto;
      doc.setLineWidth(0.1);
      doc.setDrawColor(200);
      doc.line(this.M, y - 3, this.PW - this.M, y - 3);
      doc.setDrawColor(0);
    }
    y += 2;

    // ── Observaciones ──
    if (r.notas) {
      y = this.ensurePage(doc, y, 24);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Observaciones', this.M, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const lines = doc.splitTextToSize(r.notas, this.PW - this.M * 2) as string[];
      doc.text(lines, this.M, y);
      y += lines.length * 4 + 4;
    }

    // ── Líneas de firma: Solicitante / Aprobó / Recibió ──
    y = this.ensurePage(doc, y, 40);
    y += 22;
    const w = 52;
    const gap = (this.PW - this.M * 2 - w * 3) / 2;
    const firmas: [string, string][] = [
      ['Solicitante', r.solicitante_nombre || ''],
      ['Aprobó', r.atendido_por_nombre || ''],
      ['Recibió', ''],
    ];
    firmas.forEach(([rol, nombre], i) => {
      const x = this.M + i * (w + gap);
      doc.setLineWidth(0.3);
      doc.line(x, y, x + w, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(rol, x, y + 5);
      doc.setFont('helvetica', 'normal');
      if (nombre) doc.text(doc.splitTextToSize(nombre, w)[0], x, y + 9);
    });

    return doc;
  }

  async compartir(r: RequisicionDetalle, avance: RequisicionAvanceItem[], estadoTexto: string): Promise<void> {
    const filename = this.filename(r);
    const doc = this.build(r, avance, estadoTexto);
    const texto = `Requisición ${requisicionCodigo(r.folio)}`;
    if (Capacitor.isNativePlatform()) {
      const base64 = this.stripDataUrl(doc.output('datauristring'));
      const w = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache });
      await Share.share({ title: texto, text: texto, url: w.uri, dialogTitle: 'Compartir requisición' });
      return;
    }
    const blob = doc.output('blob');
    const file = new File([blob], filename, { type: 'application/pdf' });
    const navAny = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (navAny.canShare?.({ files: [file] }) && navigator.share) {
      await navigator.share({ files: [file], title: texto, text: texto } as ShareData);
      return;
    }
    this.webDownload(blob, filename);
  }

  private filename(r: RequisicionDetalle): string {
    return `requisicion-${requisicionCodigo(r.folio)}-${(r.id || '').slice(0, 6)}.pdf`.replace(/[^\w.-]+/g, '-');
  }

  private kv(doc: jsPDF, x: number, y: number, k: string, v: string, w: number): void {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    doc.text(k.toUpperCase(), x, y);
    doc.setTextColor(20);
    doc.setFontSize(10);
    doc.text((doc.splitTextToSize(v || '—', w) as string[]).slice(0, 2), x, y + 4);
  }

  private ensurePage(doc: jsPDF, y: number, need: number): number {
    if (y + need > this.PH - this.M) {
      doc.addPage();
      return this.M;
    }
    return y;
  }

  private num(n: number): string {
    return new Intl.NumberFormat('es-DO', { maximumFractionDigits: 2 }).format(n);
  }

  private stripDataUrl(s: string): string {
    const i = s.indexOf('base64,');
    return i >= 0 ? s.slice(i + 7) : s;
  }

  private webDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
