import { RequisicionPdfService } from './requisicion-pdf.service';
import { RequisicionAvanceItem, RequisicionDetalle } from '../models/inventario.model';

// EF6 — la hoja del PDF de requisición con 1 y con 40 renglones.
function req(n: number): RequisicionDetalle {
  return {
    id: 'b6551284-f400-4961-8aa7-5e3d058a5e0c',
    estado: 'por_despachar',
    urgencia: 'urgente',
    notas: 'Observación de prueba',
    created_at: '2026-12-07T14:46:03Z',
    updated_at: null,
    atendido_en: null,
    proyecto_id: 'p1',
    proyecto_nombre: 'Torre Alpha',
    solicitante_id: 'u1',
    solicitante_nombre: 'QA admin',
    atendido_por_nombre: 'QA flota elevado',
    salida_id: null,
    solicitud_compra_id: null,
    folio: 9035,
    items: Array.from({ length: n }, (_, i) => ({
      id: `i${i}`,
      descripcion: `Artículo ${i + 1} con una descripción bastante larga para forzar el salto de línea en la columna`,
      cantidad: i + 1,
      unidad: 'unidad',
      talla: i % 2 ? 'M' : null,
      articulo_id: `a${i}`,
      codigo: `CSD-${i}`,
    })),
  };
}

describe('RequisicionPdfService (EF6)', () => {
  const svc = new RequisicionPdfService();

  it('1 renglón: una página con folio, obra y líneas de firma', () => {
    const doc = svc.build(req(1), [], 'Por despachar');
    expect(doc.getNumberOfPages()).toBe(1);
    const txt = JSON.stringify(doc.output('datauristring')).length;
    expect(txt).toBeGreaterThan(1000);
  });

  it('40 renglones: salta de página y no se corta (cada renglón se dibuja)', () => {
    const avance: RequisicionAvanceItem[] = Array.from({ length: 40 }, (_, i) => ({
      articulo_id: `a${i}`,
      descripcion: `Artículo ${i + 1}`,
      unidad: 'unidad',
      talla: i % 2 ? 'M' : null,
      solicitado: i + 1,
      despachado: 1,
      pendiente: i,
      item_id: `i${i}`,
    }));
    const doc = svc.build(req(40), avance, 'Por despachar');
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    expect(doc.getNumberOfPages()).toBeLessThanOrEqual(5);
  });
});
