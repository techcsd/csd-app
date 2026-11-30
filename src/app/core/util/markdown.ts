import { marked } from 'marked';
import DOMPurify from 'dompurify';

/**
 * CQ2 — Dev notes editable: conversión Markdown ↔ HTML para el editor enriquecido
 * (contenteditable + execCommand, mismo patrón de `nota-editor.ts`). El contenido
 * SIGUE guardándose como Markdown plano en `sgc.notas.contenido` (formato='markdown',
 * igual que la web) — estas funciones solo sirven de puente visual en el editor.
 *
 * `htmlToMarkdown` cubre un subconjunto a propósito (h1-h3, bold/italic, listas,
 * saltos de línea, texto plano): estructuras más ricas que puedan llegar de la web
 * (bloques de código, tablas, citas) se ven bien al ABRIR la nota (vía
 * `markdownToHtml`, que usa `marked` — soporta todo Markdown), pero si el usuario
 * EDITA esa nota en modo enriquecido esas estructuras se aplanan a texto en el
 * siguiente guardado. El modo "Texto simple" (textarea cruda) evita esa pérdida.
 */

/**
 * CS2 — esquema que el editor de notas de la web usa para imágenes pegadas:
 * `![alt](nota-img:<ruta-en-el-bucket>)`. No es una URL cargable (la ruta vive en
 * el bucket privado `notas-imagenes`, requiere una URL firmada) — se guarda así en
 * el Markdown para no "pesar" el contenido con URLs que vencen.
 */
const NOTA_IMG_SCHEME = 'nota-img:';

/** Markdown → HTML saneado, para hidratar el `contenteditable`/vista al abrir una nota.
 *  Las imágenes `nota-img:` quedan SIN `src` (ruta inválida para el navegador) y con
 *  `data-nota-img-path` — `resolverImagenesNota` las completa con la URL firmada real.
 *
 *  OJO (bug real, encontrado probando en un Samsung real): `nota-img:` no es un esquema
 *  de URI que DOMPurify reconozca como seguro — `DOMPurify.sanitize()` se come el `src`
 *  ENTERO antes de que este código pueda leerlo, si se saneara DESPUÉS de convertir.
 *  Por eso la conversión a `data-nota-img-path` pasa ANTES del saneo (sobre el HTML
 *  crudo de `marked`, con una sustitución de texto simple — no ejecuta nada, DOMPurify
 *  sigue limpiando todo lo demás después).
 */
export function markdownToHtml(md: string): string {
  const raw = md ?? '';
  if (!raw.trim()) return '';
  const rendered = marked.parse(raw, { async: false, breaks: true }) as string;
  const pre = rendered.replace(
    /<img([^>]*)\ssrc="nota-img:([^"]*)"([^>]*)>/g,
    '<img$1 class="nota-img-pendiente" data-nota-img-path="$2"$3>',
  );
  return DOMPurify.sanitize(pre, { ADD_ATTR: ['data-nota-img-path'] });
}

/**
 * CS2 — resuelve las imágenes `nota-img:` ya hidratadas en el DOM (`data-nota-img-path`)
 * a su URL firmada real, vía el `resolver` (normalmente `NotasService.resolverImagenUrl`,
 * que pide la URL firmada al bucket privado `notas-imagenes`). Si el bucket/ruta no
 * existe o falla, la imagen queda oculta (nunca una ruta rota visible). Idempotente
 * (marca `data-resuelta` para no repetir la llamada en re-renders).
 */
export async function resolverImagenesNota(
  root: HTMLElement,
  resolver: (path: string) => Promise<string | null>,
): Promise<void> {
  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-nota-img-path]:not([data-resuelta])'));
  await Promise.all(
    imgs.map(async (img) => {
      const path = img.getAttribute('data-nota-img-path') ?? '';
      img.setAttribute('data-resuelta', '1');
      const url = path ? await resolver(path).catch(() => null) : null;
      img.classList.remove('nota-img-pendiente');
      if (url) {
        // El signed URL puede "existir" aunque el objeto ya no esté en el bucket
        // (createSignedUrl no siempre valida existencia) — si la carga real falla,
        // EC10: se re-firma UNA vez (la URL pudo vencer con la pantalla abierta > 1 h) y,
        // si vuelve a fallar, se oculta (nunca una ruta rota visible).
        img.onload = () => img.removeAttribute('data-reintento');
        img.onerror = () => {
          if (img.getAttribute('data-reintento') === '1') {
            img.classList.add('nota-img-rota');
            return;
          }
          img.setAttribute('data-reintento', '1');
          void refirmarImagenNota(img, resolver).then((ok) => {
            if (!ok) img.classList.add('nota-img-rota');
          });
        };
        img.setAttribute('data-firmada-en', String(Date.now()));
        img.src = url;
      } else {
        img.classList.add('nota-img-rota');
      }
    }),
  );
}

/** EC10 — las URL firmadas duran 1 h; se re-firman al actuar si pasaron más de 50 min. */
export const NOTA_IMG_TTL_MS = 50 * 60 * 1000;

/**
 * EC10 — pide una URL firmada NUEVA para una imagen de nota ya pintada y la aplica.
 * Nunca guarda la URL: se llama en el momento de la acción (ampliar) o tras un error de carga.
 * @returns true si obtuvo una URL nueva (la carga posterior la valida `onerror`).
 */
export async function refirmarImagenNota(
  img: HTMLImageElement,
  resolver: (path: string) => Promise<string | null>,
): Promise<boolean> {
  const path = img.getAttribute('data-nota-img-path');
  if (!path) return false;
  const url = await resolver(path).catch(() => null);
  if (!url) return false;
  img.classList.remove('nota-img-rota');
  img.setAttribute('data-firmada-en', String(Date.now()));
  img.src = url;
  return true;
}

/** EC10 — ¿la URL firmada de esta imagen ya venció (o está por vencer)? */
export function imagenNotaVencida(img: HTMLImageElement, ahora = Date.now()): boolean {
  const t = Number(img.getAttribute('data-firmada-en') ?? 0);
  return !!img.getAttribute('data-nota-img-path') && (!t || ahora - t > NOTA_IMG_TTL_MS);
}

/**
 * DB2 — agrupa bloques consecutivos que contienen ÚNICAMENTE una imagen (sin texto
 * al lado, p. ej. varias fotos pegadas seguidas en una dev-note) en una sola galería
 * horizontal con scroll (miniaturas ~150px), en vez de apilarlas una debajo de otra
 * a ancho completo — en una captura de pantalla de teléfono eso era mucho scroll
 * vertical para ver 3-4 fotos. Un bloque con texto + imagen NO se toca. Idempotente
 * sobre el DOM recién pintado (se llama una vez por render completo, ver
 * `markdown-view.ts`); mueve los `<img>` (ya con sus clases/estado) sin clonarlos.
 */
export function agruparImagenesConsecutivas(root: HTMLElement): void {
  const bloques = Array.from(root.children) as HTMLElement[];
  let i = 0;
  while (i < bloques.length) {
    if (!soloImagen(bloques[i])) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < bloques.length && soloImagen(bloques[j])) j++;
    if (j - i >= 2) {
      const galeria = document.createElement('div');
      galeria.className = 'md-galeria';
      for (let k = i; k < j; k++) {
        const img = soloImagen(bloques[k])!;
        const item = document.createElement('div');
        item.className = 'md-galeria__item';
        item.appendChild(img); // mueve el <img> tal cual (conserva clases/estado)
        galeria.appendChild(item);
      }
      bloques[i].replaceWith(galeria);
      for (let k = i + 1; k < j; k++) bloques[k].remove();
    }
    i = j;
  }
}

/** Devuelve el `<img>` si `el` ES una imagen o contiene ÚNICAMENTE una imagen
 *  (ningún texto hermano) — nunca un párrafo con texto + imagen. */
function soloImagen(el: Element): HTMLImageElement | null {
  if (el.tagName === 'IMG') return el as HTMLImageElement;
  if (el.children.length === 1 && el.children[0].tagName === 'IMG' && !(el.textContent ?? '').trim()) {
    return el.children[0] as HTMLImageElement;
  }
  return null;
}

/** CS2 — `![alt](nota-img:<ruta>)` de vuelta, a partir del `data-nota-img-path` que
 *  `markdownToHtml` dejó (NUNCA la `src` resuelta — esa es una URL firmada que vence
 *  y no debe guardarse). null si la imagen no tiene ruta (no debería pasar). */
function imgToMd(e: Element): string | null {
  const path = e.getAttribute('data-nota-img-path');
  if (!path) return null;
  return `![${e.getAttribute('alt') ?? ''}](${NOTA_IMG_SCHEME}${path})`;
}

/** Texto inline (negrita/cursiva/saltos) dentro de un bloque — recursivo. */
function inlineToMd(el: Element): string {
  let out = '';
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      out += child.textContent ?? '';
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const e = child as Element;
    switch (e.tagName) {
      case 'BR':
        out += '\n';
        break;
      case 'B':
      case 'STRONG':
        out += `**${inlineToMd(e)}**`;
        break;
      case 'I':
      case 'EM':
        out += `*${inlineToMd(e)}*`;
        break;
      case 'IMG':
        out += imgToMd(e) ?? '';
        break;
      default:
        out += inlineToMd(e); // U y demás: sin equivalente Markdown simple → pasa el texto
    }
  }
  return out;
}

/** Bloques (encabezados/listas/párrafos) → líneas Markdown — recursivo. */
function blockToMd(el: Element): string[] {
  const lines: string[] = [];
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const t = (child.textContent ?? '').trim();
      if (t) lines.push(t);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const e = child as Element;
    switch (e.tagName) {
      case 'H1':
        lines.push(`# ${inlineToMd(e).trim()}`);
        break;
      case 'H2':
        lines.push(`## ${inlineToMd(e).trim()}`);
        break;
      case 'H3':
        lines.push(`### ${inlineToMd(e).trim()}`);
        break;
      case 'UL':
        for (const li of Array.from(e.children)) {
          if (li.tagName === 'LI') lines.push(`- ${inlineToMd(li).trim()}`);
        }
        break;
      case 'OL': {
        let i = 1;
        for (const li of Array.from(e.children)) {
          if (li.tagName === 'LI') {
            lines.push(`${i}. ${inlineToMd(li).trim()}`);
            i++;
          }
        }
        break;
      }
      case 'DIV':
      case 'P':
        // El WebView suele envolver cada línea escrita en su propio DIV/P (sin
        // bloques anidados reales en este editor) → cada uno es una línea nueva.
        lines.push(...blockToMd(e));
        break;
      case 'IMG': {
        // CS2 — imagen pegada en la web (`nota-img:`): se preserva tal cual, nunca
        // se pisa ni se "aplana" al editar el resto de la nota desde el móvil.
        const md = imgToMd(e);
        if (md) lines.push(md);
        break;
      }
      case 'BR':
        lines.push('');
        break;
      default: {
        const t = inlineToMd(e).trim();
        if (t) lines.push(t);
      }
    }
  }
  return lines;
}

/** HTML del `contenteditable` → Markdown plano (lo que se guarda en `contenido`). */
export function htmlToMarkdown(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html ?? '';
  const lines = blockToMd(div);
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Quita negrita/cursiva/tachado/código inline y deja enlaces como "texto (url)". */
function aplicarEnfasisInline(texto: string): string {
  return texto
    // EA8 — imagen `![alt](nota-img:ruta)` → "[imagen]" (antes quedaba `!alt (nota-img:ruta)`).
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '[imagen]')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)') // [texto](url)
    .replace(/~~(.+?)~~/g, '$1') // ~~tachado~~
    .replace(/\*\*\*(.+?)\*\*\*/g, '$1') // ***negrita cursiva***
    .replace(/\*\*(.+?)\*\*/g, '$1') // **negrita**
    .replace(/__(.+?)__/g, '$1') // __negrita__
    // DU3 — sin lookbehind (`(?<!…)` rompe TODO el chunk en Safari/iOS < 16.4 → pantalla en blanco).
    .replace(/(^|[^*])\*([^*]+?)\*(?!\*)/g, '$1$2') // *cursiva*
    .replace(/(^|[^_])_([^_]+?)_(?!_)/g, '$1$2') // _cursiva_
    .replace(/`([^`]+)`/g, '$1'); // `código`
}

/**
 * CQ2 — "Mandar a ronda": Markdown → texto plano legible para pegar en un chat
 * que no renderiza Markdown (WhatsApp, etc). Espejo exacto del `markdownAPlano`
 * de la web (`src/shared/utils/markdown-a-plano.util.ts`) para que el texto
 * copiado se vea igual venga de donde venga.
 */
export function markdownAPlano(markdown: string): string {
  const lineas = (markdown ?? '').split('\n');
  const out: string[] = [];
  let enBloqueCodigo = false;

  for (const linea of lineas) {
    if (/^\s*```/.test(linea)) {
      enBloqueCodigo = !enBloqueCodigo;
      continue;
    }
    if (enBloqueCodigo) {
      out.push(linea);
      continue;
    }

    let l = linea;

    if (/^\s*\|.*\|\s*$/.test(l)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;
      l = l
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
        .join(' — ');
      out.push(l);
      continue;
    }

    const checkbox = /^(\s*)[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(l);
    if (checkbox) {
      const marcado = checkbox[2].toLowerCase() === 'x';
      l = `${checkbox[1]}${marcado ? '☑' : '☐'} ${checkbox[3]}`;
      out.push(aplicarEnfasisInline(l));
      continue;
    }

    const heading = /^(\s*)#{1,6}\s+(.*)$/.exec(l);
    if (heading) {
      l = `${heading[1]}${heading[2]}`;
      out.push(aplicarEnfasisInline(l));
      continue;
    }

    const cita = /^(\s*)>\s?(.*)$/.exec(l);
    if (cita) {
      l = `${cita[1]}${cita[2]}`;
      out.push(aplicarEnfasisInline(l));
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(l)) {
      out.push('—————');
      continue;
    }

    out.push(aplicarEnfasisInline(l));
  }

  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * EA8 — vista previa corta de una nota para listas: texto plano sin sintaxis Markdown
 * (las imágenes salen como "[imagen]", nunca como `![…](nota-img:…)`), en una sola
 * línea y recortada a `max` caracteres.
 */
export function previewNota(markdown: string, max = 120): string {
  const plano = markdownAPlano(markdown ?? '').replace(/\s+/g, ' ').trim();
  return plano.length > max ? `${plano.slice(0, max - 1).trimEnd()}…` : plano;
}
