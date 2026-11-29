import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe, Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { InventarioService } from '../../../core/services/inventario.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { NetworkService } from '../../../core/services/network.service';
import { ToastService } from '../../../core/services/toast.service';
import { ArticuloAlias, ArticuloCat, Bodega, CategoriaInv, esArticuloExterno, propiedadLabel } from '../../../core/models/inventario.model';
import { MOTION_DIRECTIVES } from '../../../shared/motion';

/** Z17 — detalle de un artículo: foto grande, código, categoría, propiedad,
 *  unidad y stock del almacén elegido. Se abre al tocar un artículo en
 *  existencias / salida / entrada / conduces. */
/** EB-09 — fila de «Stock por almacén»; `ubicaciones` solo viene con >1 ubicación activa. */
interface StockAlmacenFila {
  bodegaId: string;
  nombre: string;
  cantidad: number;
  unidad: string;
  destacado: boolean;
  ubicaciones: { nombre: string; cantidad: number; principal: boolean }[];
  cacheadaA: string | null;
}

@Component({
  selector: 'app-articulo-detalle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, FormsModule, Skeleton, TranslatePipe, ...MOTION_DIRECTIVES],
  templateUrl: './articulo-detalle.html',
  styleUrl: './articulo-detalle.scss',
})
export class ArticuloDetallePage {
  private inventario = inject(InventarioService);
  private ctx = inject(UserContextService);
  private net = inject(NetworkService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  private router = inject(Router);
  private i18n = inject(I18nService);

  readonly propiedadLabel = propiedadLabel;

  /** AS20 — ¿el usuario puede editar el catálogo? (admin o módulo inventario). */
  puedeEditar = this.ctx.puedeOperarSubmodulo.bind(this.ctx);

  /** AS20 — abre la edición del artículo. */
  editar(): void {
    const a = this.articulo();
    if (a) void this.router.navigate(['/inventario/articulo', a.id, 'editar']);
  }

  /**
   * BJ6 — Duplicar: abre el formulario de CREACIÓN prellenado con el contenido del
   * artículo origen (nombre "(copia)", categoría, unidad, propiedad, nota), dejando
   * el original INTACTO. El código lo acuña el servidor al guardar (CSD-…); NO se
   * heredan la foto ni las imágenes (apuntan a la ruta del id ORIGEN). `requiere_talla`
   * viaja sólo para AVISAR en el formulario (la talla es atributo del pedido). Espejo
   * del `duplicar()` de la web.
   */
  duplicar(): void {
    const a = this.articulo();
    if (!a) return;
    void this.router.navigate(['/inventario/articulo-nuevo'], {
      state: {
        duplicarDe: {
          nombre: a.nombre,
          categoria_id: a.categoria_id,
          unidad: a.unidad,
          propiedad: a.propiedad,
          nota: a.nota,
          requiere_talla: a.requiere_talla,
        },
      },
    });
  }

  /** AP3 — kardex del artículo en un almacén concreto. */
  verKardex(bodegaId: string): void {
    const a = this.articulo();
    if (!a || !bodegaId) return;
    void this.router.navigate(['/inventario/kardex', bodegaId, a.id]);
  }

  loading = signal(true);
  articulo = signal<ArticuloCat | null>(null);
  categorias = signal<CategoriaInv[]>([]);
  bodega = signal<Bodega | null>(null);
  stock = signal<{ cantidad: number; unidad: string } | null>(null);
  lightbox = signal(false);
  /** AS20 — stock por almacén (todos), para el catálogo global. */
  stockPorAlmacen = signal<StockAlmacenFila[]>([]);
  cargandoStock = signal(false);

  // AU12 — apodos del artículo (gestión para admin/inventario).
  aliases = signal<ArticuloAlias[]>([]);
  nuevoAlias = signal('');
  aliasBusy = signal(false);

  get puedeApodos(): boolean {
    return this.puedeEditar('inventario.articulos');
  }
  get online(): boolean {
    return this.net.online();
  }

  categoriaNombre = computed(() => {
    const a = this.articulo();
    if (!a?.categoria_id) return this.i18n.t('Sin categoría');
    return this.categorias().find((c) => c.id === a.categoria_id)?.nombre ?? this.i18n.t('Sin categoría');
  });
  esExterno = computed(() => esArticuloExterno(this.articulo()?.propiedad));

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    const bodegaId = this.route.snapshot.queryParamMap.get('bodega') ?? '';
    this.loading.set(true);
    try {
      const [a, cats, bodegas] = await Promise.all([
        this.inventario.getArticulo(id),
        this.inventario.getCategorias().catch(() => []),
        this.inventario.getBodegas().catch(() => []),
      ]);
      this.articulo.set(a);
      this.categorias.set(cats);
      if (bodegaId) {
        this.bodega.set(bodegas.find((b) => b.id === bodegaId) ?? null);
        const s = await this.inventario.stockArticuloBodega(id, bodegaId);
        this.stock.set(s);
      }
      // AS20 — stock por almacén (todos). En paralelo; tolerante a offline (los
      // que no respondan quedan fuera). Con mayor cantidad primero.
      if (a && bodegas.length) void this.cargarStockPorAlmacen(id, bodegas, bodegaId, a.unidad);
      // AU12 — apodos (solo admin/inventario; el RPC está gateado). Best-effort.
      if (a && this.puedeApodos) void this.cargarAlias(id);
    } finally {
      this.loading.set(false);
    }
  }

  /** AU12 — carga los apodos del artículo (best-effort). */
  private async cargarAlias(articuloId: string): Promise<void> {
    try {
      this.aliases.set(await this.inventario.listarAlias(articuloId));
    } catch {
      /* sin permiso / offline — no bloquea el detalle */
    }
  }

  /** AU12 — agrega un apodo (online). */
  async agregarApodo(): Promise<void> {
    const alias = this.nuevoAlias().trim();
    const a = this.articulo();
    if (!alias || !a || this.aliasBusy()) return;
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para agregar apodos.'));
      return;
    }
    this.aliasBusy.set(true);
    try {
      await this.inventario.agregarAlias(a.id, alias);
      this.nuevoAlias.set('');
      await this.cargarAlias(a.id);
      this.toast.success(this.i18n.t('Apodo agregado.'));
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo agregar el apodo.'));
    } finally {
      this.aliasBusy.set(false);
    }
  }

  /** AU12 — quita un apodo (online). */
  async quitarApodo(alias: ArticuloAlias): Promise<void> {
    const a = this.articulo();
    if (!a || this.aliasBusy()) return;
    if (!this.net.online()) {
      this.toast.error(this.i18n.t('Necesitas conexión para quitar apodos.'));
      return;
    }
    this.aliasBusy.set(true);
    try {
      await this.inventario.eliminarAlias(alias.id);
      await this.cargarAlias(a.id);
    } catch (e) {
      this.toast.error(e instanceof Error ? e.message : this.i18n.t('No se pudo quitar el apodo.'));
    } finally {
      this.aliasBusy.set(false);
    }
  }

  /** AS20 — consulta el stock del artículo en cada almacén (paralelo, best-effort). */
  private async cargarStockPorAlmacen(
    articuloId: string,
    bodegas: Bodega[],
    bodegaCtx: string,
    unidadArt: string | null,
  ): Promise<void> {
    this.cargandoStock.set(true);
    try {
      // EB-09 — un almacén con >1 ubicación muestra además su desglose; la cifra del almacén = suma de sus ubicaciones.
      const mapa = await this.inventario.mapaUbicaciones().catch(() => ({}) as Record<string, never[]>);
      const filas = await Promise.all(
        bodegas.map(async (b): Promise<StockAlmacenFila | null> => {
          const s = await this.inventario.stockArticuloBodega(articuloId, b.id);
          const subdividido = (mapa[b.id]?.length ?? 0) > 1;
          const u = subdividido ? await this.inventario.stockPorUbicacion(articuloId, b.id) : null;
          // Offline: sin cifra clásica, el total sale de la caché de ubicaciones (con su hora).
          const cantidad = s ? s.cantidad : u ? u.total : null;
          if (cantidad === null) return null;
          return {
            bodegaId: b.id,
            nombre: b.nombre,
            cantidad,
            unidad: s?.unidad || unidadArt || '',
            destacado: b.id === bodegaCtx,
            ubicaciones: u ? u.filas.map((f) => ({ nombre: f.nombre, cantidad: f.cantidad, principal: f.principal })) : [],
            // Solo si la cifra viene de CACHÉ se rotula la hora: nunca un total viejo como si fuera actual.
            cacheadaA: u?.desdeCache && u.at ? new Date(u.at).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }) : null,
          };
        }),
      );
      const list = filas.filter((f): f is NonNullable<typeof f> => f !== null);
      list.sort((a, b) => Number(b.destacado) - Number(a.destacado) || b.cantidad - a.cantidad);
      this.stockPorAlmacen.set(list);
    } finally {
      this.cargandoStock.set(false);
    }
  }

  back(): void {
    this.location.back();
  }
}
