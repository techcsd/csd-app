import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ArticuloBusqueda, ArticuloCat, CategoriaInv } from '../../../core/models/inventario.model';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { otroConExistencia } from '../../../core/util/duplicados-existencia.util';
import { articuloSeleccionable, SoloOdooService } from '../../../core/services/solo-odoo.service';

const SIN_CATEGORIA = -1;

/**
 * Browse-and-tap material picker (R16). Categories come first — the daily ones
 * (destacadas: Clavos/Madera/Acero…) at the top; the rest behind their own
 * category. Tap a category to see its articles; search always spans everything.
 * Already-added items are hidden.
 */
@Component({
  selector: 'app-articulo-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DecimalPipe, TranslatePipe],
  templateUrl: './articulo-picker.html',
  styleUrl: './articulo-picker.scss',
})
export class ArticuloPicker {
  private i18n = inject(I18nService);
  /** EM16 — con «solo artículos de Odoo» encendido (apagado por defecto) se ocultan los que no tienen producto de Odoo. */
  private soloOdoo = inject(SoloOdooService);
  articulos = input<ArticuloCat[]>([]);
  categorias = input<CategoriaInv[]>([]);
  exclude = input<string[]>([]);
  /** AE — modo solo-buscador: sin grilla de categorías; el usuario teclea y elige.
   *  Con la búsqueda vacía muestra un hint (no vuelca todo el catálogo). */
  soloBuscador = input<boolean>(false);
  /** AO3 — stock disponible por artículo del almacén de origen. `null` = no verificar
   *  (offline / origen sin stock, ej. ferretería) → no se marca ni bloquea nada. Con
   *  mapa presente, los artículos en 0 salen deshabilitados y se muestra el disponible. */
  stock = input<Record<string, number> | null>(null);
  /** EM16 — nombre del almacén del que sale el stock («En Bodega Central: 4»). Sin nombre, el rótulo de antes («4 disp.»). */
  almacenNombre = input<string>('');
  /** AW6 — buscador FUZZY server-side opcional (RPC buscar_articulos, pg_trgm): tolera
   *  typos/acentos y encuentra artículos que no están en la lista local cargada. Si no
   *  se pasa (o offline / <2 chars), el picker se comporta igual que antes (solo local). */
  buscador = input<((q: string) => Promise<ArticuloCat[]>) | null>(null);
  picked = output<ArticuloCat>();

  /** AW6 — resultados del buscador fuzzy del server (se fusionan con los locales). */
  private serverHits = signal<ArticuloCat[]>([]);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchSeq = 0;

  constructor() {
    void this.soloOdoo.asegurar();
    // AW6 — al teclear, dispara la búsqueda fuzzy del server con debounce (300ms).
    // Es aditivo: si no hay `buscador`, serverHits queda vacío y no cambia nada.
    effect(() => {
      const q = this.query().trim();
      const fn = this.buscador();
      if (this.searchTimer) clearTimeout(this.searchTimer);
      if (!fn || q.length < 2) {
        this.serverHits.set([]);
        return;
      }
      const seq = ++this.searchSeq;
      this.searchTimer = setTimeout(() => {
        void fn(q)
          .then((hits) => {
            if (seq === this.searchSeq) this.serverHits.set(hits);
          })
          .catch(() => {
            if (seq === this.searchSeq) this.serverHits.set([]);
          });
      }, 300);
    });
  }

  /** AO3 — disponible del artículo; null si no se pasó mapa (no marcar). Un artículo
   *  ausente del mapa con stock cargado = 0 (el almacén no lo tiene). */
  stockDe(id: string): number | null {
    const m = this.stock();
    if (!m) return null;
    return id in m ? m[id] : 0;
  }
  /** AO3 — sin existencia conocida (0) → no se puede sacar. */
  sinStock(a: ArticuloCat): boolean {
    const s = this.stockDe(a.id);
    return s !== null && s <= 0;
  }
  /** AO3 — bloqueo inmediato: no emite un artículo sin stock. */
  pick(a: ArticuloCat): void {
    if (this.sinStock(a)) return;
    this.picked.emit(a);
  }

  query = signal('');
  /** Selected category id, or null while showing the category grid. */
  categoriaSel = signal<number | null>(null);

  private disponibles = computed(() => {
    const ex = new Set(this.exclude());
    // DT2a — los artículos en 0 NO se ocultan: se muestran deshabilitados ("Sin existencia aquí")
    // para que se vea que existen en el catálogo (AP3 los ocultaba y parecían no existir).
    const solo = this.soloOdoo.activo();
    return this.articulos().filter((a) => !ex.has(a.id) && articuloSeleccionable(a, solo));
  });

  /** EM16 — un hit del buscador fuzzy: si no trae el vínculo a Odoo, se resuelve con el catálogo local. */
  private seleccionableHit(a: ArticuloCat): boolean {
    const solo = this.soloOdoo.activo();
    if (!solo) return true;
    if (a.odoo_product_id !== undefined) return articuloSeleccionable(a, solo);
    const local = this.articulos().find((x) => x.id === a.id);
    return local ? articuloSeleccionable(local, solo) : true;
  }

  /** Categories to show as chips: destacadas first, then by orden. */
  categoriaChips = computed(() => {
    const cats = [...this.categorias()].sort(
      (a, b) => Number(b.destacada) - Number(a.destacada) || a.orden - b.orden,
    );
    const withCat = cats.map((c) => ({ id: c.id, nombre: c.nombre, destacada: c.destacada }));
    if (this.disponibles().some((a) => a.categoria_id == null)) {
      withCat.push({ id: SIN_CATEGORIA, nombre: this.i18n.t('Sin categoría'), destacada: false });
    }
    return withCat;
  });

  private childrenOf(catId: number): Set<number> {
    return new Set(this.categorias().filter((c) => c.padre_id === catId).map((c) => c.id));
  }

  nombreCategoria = computed(
    () => this.categorias().find((c) => c.id === this.categoriaSel())?.nombre
      ?? (this.categoriaSel() === SIN_CATEGORIA ? this.i18n.t('Sin categoría') : ''),
  );

  /** Whether we drive the UI by categories (only when categories were provided). */
  hasCategorias = computed(() => this.categorias().length > 0);

  /** AW6 — normaliza para buscar: minúsculas + sin acentos (el usuario teclea sin tildes). */
  private norm(s: string | null | undefined): string {
    return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  /** EG7 — «posible duplicado»: el servidor lo marca, o el nombre trae «(copia)» (duplicados que llegan de Odoo). */
  esDuplicado(a: ArticuloCat): boolean {
    return (a as ArticuloCat & { posible_duplicado?: boolean }).posible_duplicado === true || /\(copia\)/i.test(a.nombre);
  }

  /** EH6 — «hay N en <otro código>»: con mapa de existencias, un artículo en 0 avisa si el mismo material con otro código tiene. */
  hayEnOtro(a: ArticuloCat): { codigo: string; cantidad: number } | null {
    const mapa = this.stock();
    if (!mapa) return null;
    return otroConExistencia(a, this.articulos(), (id) => mapa[id]);
  }

  /** EG7 — con mapa de existencias, los que tienen existencia van primero y los de 0 al final (orden estable). */
  private conExistenciaPrimero(lista: ArticuloCat[]): ArticuloCat[] {
    if (!this.stock()) return lista;
    return lista
      .map((a, i) => ({ a, i, sin: this.sinStock(a) ? 1 : 0 }))
      .sort((x, y) => x.sin - y.sin || x.i - y.i)
      .map((x) => x.a);
  }

  visible = computed(() => this.conExistenciaPrimero(this.visibleSinOrden()));

  private visibleSinOrden = computed(() => {
    const q = this.norm(this.query().trim());
    const items = this.disponibles();
    if (q) {
      // AW6 — búsqueda más amigable: sin acentos y por TODAS las palabras escritas
      // (orden libre): "tubo pvc" matchea "PVC tubería"; también por código.
      const tokens = q.split(/\s+/).filter(Boolean);
      const locales = items.filter((a) => {
        const nombre = this.norm(a.nombre);
        const codigo = this.norm(a.codigo);
        return tokens.every((t) => nombre.includes(t) || codigo.includes(t));
      });
      // AW6 — completa con los hits FUZZY del server (typos/pg_trgm) que el filtro
      // local no cazó, respetando exclude + stock. Aditivo: sin `buscador`, vacío.
      const ex = new Set(this.exclude());
      const yaEsta = new Set(locales.map((a) => a.id));
      const extra = this.serverHits().filter(
        (a) => !yaEsta.has(a.id) && !ex.has(a.id) && !this.sinStock(a) && this.seleccionableHit(a),
      );
      return [...locales, ...extra];
    }
    // No categories provided → flat list (conteo/pedir keep their old behavior).
    if (!this.hasCategorias()) return items;
    const sel = this.categoriaSel();
    if (sel == null) return [];
    if (sel === SIN_CATEGORIA) return items.filter((a) => a.categoria_id == null);
    const kids = this.childrenOf(sel);
    return items.filter((a) => a.categoria_id === sel || (a.categoria_id != null && kids.has(a.categoria_id)));
  });

  /** How many pickable articles a category chip holds (skips empties). */
  conteoCategoria(catId: number): number {
    const items = this.disponibles();
    if (catId === SIN_CATEGORIA) return items.filter((a) => a.categoria_id == null).length;
    const kids = this.childrenOf(catId);
    return items.filter((a) => a.categoria_id === catId || (a.categoria_id != null && kids.has(a.categoria_id))).length;
  }

  /** AU12 — si el artículo salió por un apodo, devuelve ese apodo para mostrar
   *  "coincide con el apodo «X»" (así el usuario aprende el nombre oficial). */
  apodoMatch(a: ArticuloCat): string | null {
    const b = a as ArticuloBusqueda;
    return b.match_por === 'apodo' && b.match_alias ? b.match_alias : null;
  }

  seleccionarCategoria(catId: number): void {
    this.categoriaSel.set(catId);
  }

  volverCategorias(): void {
    this.categoriaSel.set(null);
    this.query.set('');
  }
}
