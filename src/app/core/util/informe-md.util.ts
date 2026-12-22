// EM13 — los informes del agente llegan como markdown (`## Título`, `### Sección`, listas, tablas). El chat de la app
// los pintaba como texto crudo (`##`, `|---|`). Contrato REAL del servidor (SGC `agente-personal-informes.ts`): markdown
// con `## Título`, un párrafo de saludo y secciones `### …` con listas `- …` (a veces una tabla). No hay `tipo_contenido`:
// se detecta por forma, igual que la web (`mensaje-markdown.util.ts`). Nada se inyecta como HTML.

export type BloqueMd =
  | { t: 'h2' | 'h3'; texto: string }
  | { t: 'p'; texto: string }
  | { t: 'ul'; items: string[] }
  | { t: 'tabla'; cabecera: string[]; filas: string[][] };

const celdas = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** Quita el énfasis inline (`**x**`, `_x_`, `` `x` ``) para pintar texto plano. */
export function limpiarInline(s: string): string {
  return s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\s)_(.+?)_(?=\s|$)/g, '$1$2').replace(/`([^`]+)`/g, '$1');
}

/** ¿Parece un informe en markdown (y no un mensaje normal que casualmente lleva un `-`)? */
export function pareceMarkdown(texto: string | null | undefined): boolean {
  if (!texto) return false;
  return /^#{2,3} /m.test(texto) || /^\|.+\|\s*\n\|[-\s|:]+\|/m.test(texto);
}

export function parsearMarkdown(texto: string): BloqueMd[] {
  const out: BloqueMd[] = [];
  const lineas = texto.replace(/\r/g, '').split('\n');
  let i = 0;
  while (i < lineas.length) {
    const l = lineas[i].trimEnd();
    if (!l.trim()) {
      i++;
      continue;
    }
    if (l.startsWith('### ')) {
      out.push({ t: 'h3', texto: limpiarInline(l.slice(4)) });
      i++;
      continue;
    }
    if (l.startsWith('## ')) {
      out.push({ t: 'h2', texto: limpiarInline(l.slice(3)) });
      i++;
      continue;
    }
    if (l.startsWith('|')) {
      const filas: string[][] = [];
      while (i < lineas.length && lineas[i].trim().startsWith('|')) {
        if (!/^\|[-\s|:]+\|$/.test(lineas[i].trim())) filas.push(celdas(lineas[i]).map(limpiarInline));
        i++;
      }
      if (filas.length) out.push({ t: 'tabla', cabecera: filas[0], filas: filas.slice(1) });
      continue;
    }
    if (l.startsWith('- ')) {
      const items: string[] = [];
      while (i < lineas.length && lineas[i].trimStart().startsWith('- ')) {
        items.push(limpiarInline(lineas[i].trim().slice(2)));
        i++;
      }
      out.push({ t: 'ul', items });
      continue;
    }
    const parrafo: string[] = [];
    while (i < lineas.length && lineas[i].trim() && !/^(#{2,3} |\||- )/.test(lineas[i].trim())) {
      parrafo.push(lineas[i].trim());
      i++;
    }
    out.push({ t: 'p', texto: limpiarInline(parrafo.join(' ')) });
  }
  return out;
}

// ── Vista de tarjeta ────────────────────────────────────────────────────────────────────────────────

export interface Cifra {
  valor: string;
  etiqueta: string;
}

export interface SeccionInforme {
  titulo: string;
  bloques: BloqueMd[];
  /** Ruta de la app a la que lleva «Ir» (si la sección es algo que atender). */
  ir?: string;
}

export interface InformeVista {
  titulo: string;
  intro: string;
  /** Números grandes (de «En números», o el conteo de cada sección que pide atención). */
  cifras: Cifra[];
  /** «Lo que necesita tu atención»: secciones con algo pendiente, cada una con su «Ir». */
  atencion: SeccionInforme[];
  /** Lo demás (agenda, recordatorios, tablas…): detrás de «Ver detalle». */
  resto: SeccionInforme[];
}

/** Secciones que piden acción de la persona (el servidor las llama así en mañana/día/equipo). */
const ES_ATENCION = /atrasad|atenci[oó]n|necesitan|borradores|pregunta|lo que falta|sin responder|paradas|tickets|reportes|entregar hoy/i;

/** A qué pantalla de la app lleva el «Ir» de cada sección. Todo cae en Mi agente salvo lo que tiene su pantalla. */
export function rutaDeSeccion(titulo: string): string {
  const t = titulo.toLowerCase();
  if (/ticket|reporte/.test(t)) return '/admin/reportes?estado=abierto&mas_de=48h';
  if (/requisici/.test(t)) return '/solicitudes/bandeja';
  if (/borrador/.test(t)) return '/mi-agente';
  return '/mi-agente';
}

function seccionesDe(bloques: BloqueMd[]): { intro: BloqueMd[]; secciones: SeccionInforme[]; titulo: string } {
  let titulo = '';
  const intro: BloqueMd[] = [];
  const secciones: SeccionInforme[] = [];
  let actual: SeccionInforme | null = null;
  for (const b of bloques) {
    if (b.t === 'h2' && !titulo && !actual) {
      titulo = b.texto;
    } else if (b.t === 'h3' || b.t === 'h2') {
      actual = { titulo: b.texto, bloques: [] };
      secciones.push(actual);
    } else if (actual) {
      actual.bloques.push(b);
    } else {
      intro.push(b);
    }
  }
  return { intro, secciones, titulo };
}

const CIFRA = /^(.+?):\s*(\d+)\s*$/;

/** Arma la tarjeta a partir del markdown del servidor. Tolerante: cualquier markdown válido produce una vista. */
export function construirInforme(texto: string): InformeVista {
  const { intro, secciones, titulo } = seccionesDe(parsearMarkdown(texto));
  const cifras: Cifra[] = [];
  const atencion: SeccionInforme[] = [];
  const resto: SeccionInforme[] = [];
  for (const s of secciones) {
    if (/^en n[uú]meros$/i.test(s.titulo)) {
      for (const b of s.bloques) {
        if (b.t !== 'ul') continue;
        for (const it of b.items) {
          const m = it.match(CIFRA);
          if (m) cifras.push({ valor: m[2], etiqueta: m[1] });
        }
      }
      continue;
    }
    const lista = s.bloques.find((b): b is Extract<BloqueMd, { t: 'ul' }> => b.t === 'ul');
    // Una sección «de atención» solo cuenta si trae algo (lista con renglones o un aviso con texto).
    const tieneAlgo = s.bloques.some((b) => (b.t === 'ul' && b.items.length > 0) || b.t === 'p');
    if (ES_ATENCION.test(s.titulo) && tieneAlgo) {
      atencion.push({ ...s, ir: rutaDeSeccion(s.titulo) });
      if (lista && lista.items.length) cifras.push({ valor: String(lista.items.length), etiqueta: s.titulo });
    } else {
      resto.push(s);
    }
  }
  const p = intro.find((b): b is Extract<BloqueMd, { t: 'p' }> => b.t === 'p');
  return { titulo: titulo || 'Informe', intro: p?.texto ?? '', cifras: cifras.slice(0, 4), atencion, resto };
}

/** Texto plano de una línea para la vista previa de la lista de chats (nunca `##` ni `|`). */
export function resumenInforme(texto: string | null | undefined, max = 90): string {
  if (!texto) return '';
  if (!pareceMarkdown(texto)) return texto;
  const v = construirInforme(texto);
  const t = [v.titulo, v.intro].filter(Boolean).join(' · ').replace(/\s+/g, ' ');
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}
