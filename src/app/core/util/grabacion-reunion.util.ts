// EJ4 — lógica PURA de la grabadora de reuniones (cola de partes, recuperación, límites, parser del
// `analisis` de la IA). Sin Angular ni red: se prueba con specs y la usan el servicio y las pantallas.
import {
  AnalisisReunion,
  AVISO_LIMITE_SEG,
  GrabacionLocal,
  LIMITE_SEG,
  Marcador,
  MarcadorTipo,
  ParteGrabacion,
  SegmentoTranscripcion,
} from '../models/grabacion-reunion.model';

/** `42:17` o `1:02:03` para el cronómetro. */
export function fmtCrono(seg: number): string {
  const s = Math.max(0, Math.floor(seg || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  const rr = String(r).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${rr}` : `${mm}:${rr}`;
}

/** Estado del límite de 3 h: avisa desde las 2 h 45 min y corta a las 3 h. */
export function estadoLimite(seg: number): 'ok' | 'aviso' | 'limite' {
  if (seg >= LIMITE_SEG) return 'limite';
  if (seg >= AVISO_LIMITE_SEG) return 'aviso';
  return 'ok';
}

/** Nombre del objeto en `reuniones-audio`: `<grabacion>/<orden>.<ext>` (≤ 25 MB cada uno). */
export function rutaParte(grabacionSrv: string, orden: number, ext = 'm4a'): string {
  return `${grabacionSrv}/${orden}.${ext.replace(/^\./, '')}`;
}

/** Añade/actualiza un trozo (idempotente por `orden`) y los deja ordenados. */
export function agregarParte(partes: ParteGrabacion[], nueva: { orden: number; segundos: number }): ParteGrabacion[] {
  const previa = partes.find((p) => p.orden === nueva.orden);
  const resto = partes.filter((p) => p.orden !== nueva.orden);
  return [...resto, { orden: nueva.orden, segundos: nueva.segundos, subida: previa?.subida ?? false }].sort((a, b) => a.orden - b.orden);
}

export function marcarSubida(partes: ParteGrabacion[], orden: number): ParteGrabacion[] {
  return partes.map((p) => (p.orden === orden ? { ...p, subida: true } : p));
}

/** Lo que falta por subir, en orden (la cola). */
export function pendientesDeSubir(partes: ParteGrabacion[]): ParteGrabacion[] {
  return partes.filter((p) => !p.subida).sort((a, b) => a.orden - b.orden);
}

export function resumenSubida(partes: ParteGrabacion[]): { subidas: number; total: number; completo: boolean } {
  const subidas = partes.filter((p) => p.subida).length;
  return { subidas, total: partes.length, completo: partes.length > 0 && subidas === partes.length };
}

export function sumaSegundos(partes: ParteGrabacion[]): number {
  return partes.reduce((a, p) => a + (p.segundos || 0), 0);
}

export function nuevoMarcador(tipo: MarcadorTipo, segundo: number): Marcador {
  return { tipo, segundo: Math.max(0, Math.round(segundo)) };
}

export type AccionRecuperar = 'continuar' | 'terminar_y_subir' | 'ya_en_cola' | 'descartar';

/**
 * ¿Qué se le ofrece a quien reabre la app? `nativoActivo` = el servicio nativo sigue grabando esa misma
 * grabación (la app se cerró pero el servicio en primer plano no): se puede CONTINUAR.
 */
export function accionesDeRecuperacion(rec: GrabacionLocal, nativoActivo: boolean): AccionRecuperar[] {
  if (rec.estado === 'subiendo' || rec.estado === 'procesando' || rec.estado === 'lista') return ['ya_en_cola'];
  if (nativoActivo && (rec.estado === 'grabando' || rec.estado === 'pausada')) return ['continuar', 'terminar_y_subir'];
  if (rec.partes.length === 0 && rec.duracionSeg < 5) return ['descartar'];
  return ['terminar_y_subir', 'descartar'];
}

/** ¿Esta fila local pide recuperación al abrir (grabación sin terminar/subir)? */
export function necesitaRecuperar(rec: GrabacionLocal): boolean {
  return ['grabando', 'pausada', 'interrumpida', 'terminada'].includes(rec.estado);
}

// ── Parser del `analisis` (la IA puede devolver JSON incompleto o con tipos raros) ──────────────────

const arrStr = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : []);

export function parseAnalisis(raw: unknown): AnalisisReunion {
  let o: unknown = raw;
  if (typeof raw === 'string') {
    try {
      o = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!o || typeof o !== 'object') return {};
  const a = o as Record<string, unknown>;
  const lista = <T>(v: unknown, f: (x: Record<string, unknown>) => T | null): T[] =>
    Array.isArray(v) ? (v.map((x) => (x && typeof x === 'object' ? f(x as Record<string, unknown>) : null)).filter((x): x is T => x !== null)) : [];
  const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
  return {
    resumen_corto: typeof a['resumen_corto'] === 'string' ? (a['resumen_corto'] as string) : undefined,
    resumen_detallado: lista(a['resumen_detallado'], (x) => (x['texto'] ? { tema: String(x['tema'] ?? ''), texto: String(x['texto']) } : null)),
    acuerdos: lista(a['acuerdos'], (x) =>
      x['texto']
        ? {
            texto: String(x['texto']),
            responsable_nombre: x['responsable_nombre'] ? String(x['responsable_nombre']) : null,
            responsable_id: x['responsable_id'] ? String(x['responsable_id']) : null,
            fecha: typeof x['fecha'] === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x['fecha'] as string) ? (x['fecha'] as string).slice(0, 10) : null,
            segundo: num(x['segundo']),
            responsable_estado: x['responsable_estado'] ? String(x['responsable_estado']) : null,
          }
        : null,
    ),
    decisiones: arrStr(a['decisiones']),
    puntos_por_bloque: lista(a['puntos_por_bloque'], (x) => {
      const crudo = Array.isArray(x['puntos']) ? (x['puntos'] as unknown[]) : [x['puntos'] ?? x['texto']];
      const puntos = crudo
        .map((p) => (typeof p === 'string' ? p : p && typeof p === 'object' ? String((p as Record<string, unknown>)['texto'] ?? '') : ''))
        .filter((p) => !!p.trim());
      return puntos.length ? { segundo: num(x['desde_seg'] ?? x['segundo']), titulo: String(x['titulo'] ?? x['tema'] ?? ''), puntos } : null;
    }),
    riesgos: arrStr(a['riesgos']),
    preguntas_abiertas: arrStr(a['preguntas_abiertas']),
    obra_detectada: a['obra_detectada'] ? String(a['obra_detectada']) : null,
    palabras_clave: arrStr(a['palabras_clave']),
    hablantes: lista(a['hablantes'], (x) => (x['etiqueta'] ? { etiqueta: String(x['etiqueta']), nombre_probable: x['nombre_probable'] ? String(x['nombre_probable']) : null } : null)),
    cronologia: lista(a['cronologia'], (x) => (x['titulo'] ? { segundo: num(x['segundo']), titulo: String(x['titulo']) } : null)),
    sugerencias: lista(a['sugerencias'], (x) =>
      x['titulo'] ? { tipo: String(x['tipo'] ?? 'otro'), titulo: String(x['titulo']), detalle: x['detalle'] ? String(x['detalle']) : undefined, responsable_id: x['responsable_id'] ? String(x['responsable_id']) : null } : null,
    ),
  };
}

/** Transcripción segura: ordenada por segundo, sin renglones vacíos. */
export function parseTranscripcion(raw: unknown): SegmentoTranscripcion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : null))
    .filter((x): x is Record<string, unknown> => !!x && !!String(x['texto'] ?? '').trim())
    .map((x) => ({ segundo: Math.max(0, Math.round(Number(x['segundo']) || 0)), texto: String(x['texto']).trim(), hablante: x['hablante'] ? String(x['hablante']) : null }))
    .sort((a, b) => a.segundo - b.segundo);
}

/** Nombre a mostrar de un hablante: el que se le puso, o «Persona N». */
export function nombreHablante(etiqueta: string | null | undefined, nombres: Record<string, string> | null | undefined): string {
  if (!etiqueta) return '';
  return nombres?.[etiqueta]?.trim() || etiqueta;
}

/** Costo estimado legible (USD) para el administrador. */
export function fmtCosto(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  return `US$ ${Number(v).toFixed(2)}`;
}
