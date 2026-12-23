import { effect, inject, Injectable, signal } from '@angular/core';
import { db, OutboxOp } from '../db/app-db';
import { SyncService } from '../sync/sync.service';

/** V1 — módulos que tienen "documentación en proceso" (borradores + envíos). */
export type EnProcesoModulo = 'bitacora' | 'flota' | 'rrhh' | 'mensajes' | 'inventario' | 'compras';

/** Un ítem "en proceso": un borrador (Dexie) o un envío en la cola (outbox). */
export interface EnProcesoItem {
  kind: 'borrador' | 'envio';
  /** clave del borrador o id de la op del outbox. */
  id: string;
  tipo: string;
  etiqueta: string;
  /** ms — para ordenar (updated_at del borrador / created_local del envío). */
  updated_at: number;
  /** ruta para retomar el borrador. */
  ruta?: string;
  /** parte/incidente se retoman por su clave (?borrador=). */
  resumePorClave?: boolean;
  /** solo envíos: estado visible. */
  estado?: 'enviando' | 'error';
  error?: string;
  /** BR6 — solo envíos: la op cruda del outbox, para acciones inline en la
   *  tarjeta (Reintentar / Descartar / Avisar a Logística) sin ir a Pendientes. */
  op?: OutboxOp;
}

// Módulo → tipos de borrador (Dexie) y tipos de op del outbox que le pertenecen.
const BORRADOR_TIPOS: Record<EnProcesoModulo, string[]> = {
  bitacora: ['parte', 'incidente', 'cl_liberacion', 'orden_trabajo', 'cartilla'],
  // BV5 — la echada a medias (borrador 'combustible', con foto ya tomada) también
  // cuenta como "en proceso": alimenta la tarjeta "Pendiente de terminar" del home.
  flota: ['checklist', 'vehiculo', 'conductor', 'conduce', 'combustible', 'conduce_externo'],
  rrhh: [],
  mensajes: [],
  // CT5 — la recepción de un conduce a medias (cantidades/fotos/firma) también
  // cuenta como "en proceso": alimenta el badge del tile Inventario + el banner
  // de "retomar" del home.
  inventario: ['recibir'],
  // CT5 (FASE 2.4) — el carrito de "Pedir material" a medio armar: alimenta el
  // badge del tile Requisición (modulo 'compras') + el banner del home.
  compras: ['solicitud_pedir'],
};
const OUTBOX_TIPOS: Record<EnProcesoModulo, string[]> = {
  bitacora: ['bitacora', 'cl_liberacion', 'orden_trabajo', 'cartilla'],
  flota: [
    'vehiculo_entrega',
    'combustible',
    'checklist_preuso',
    'reporte_semanal',
    'mantenimiento',
    'crear_ruta',
    'conduce_transportista',
    'conduce_simple',
    'conduce_entrega',
    'conduce_estado_op',
    'conduce_entregado',
    'conduce_confirmar',
    'compra_ferreteria',
    'entrada_ferreteria_confirmar',
    'parada_avanzar',
    'ruta_estado',
    'ruta_agregar_parada',
    'ruta_cambiar_destino',
    'conduce_vincular_parada',
    'devolucion_chofer',
    'conduce_firmar_receptor',
    'conduce_recepcion',
    'conduce_transf_aceptar',
    'recepcion_rechazar',
    'accidente_vehiculo',
    'dano_vehiculo',
    'multa_conductor',
    'aviso_novedad_vehiculo',
  ],
  rrhh: ['rrhh_asignar_item', 'rrhh_asignacion_estado'],
  mensajes: ['mensaje_enviar', 'mensaje_reenviar'],
  // CT5 — el envío de la recepción (conduce_recepcion) ya se contaba en 'flota'
  // (histórico); no se duplica aquí para no inflar dos badges con el mismo envío.
  // DT6 — las capturas de inventario (AE7) vivían bajo 'flota': un almacenista SIN
  // módulo flota nunca veía un conteo/salida atascado en el badge de su tile Inventario
  // (solo en /pendientes). Ahora cuentan en 'inventario'.
  inventario: ['inv_salida', 'inv_entrada', 'inv_conteo', 'inv_devolucion_obra'],
  compras: [],
};

const OP_LABEL: Record<string, string> = {
  bitacora: 'Bitácora',
  cl_liberacion: 'Checklist de liberación',
  orden_trabajo: 'Orden de trabajo',
  cartilla: 'Cartilla de acero',
  vehiculo_entrega: 'Recibir/entregar vehículo',
  combustible: 'Registrar combustible',
  checklist_preuso: 'Uso de vehículo',
  reporte_semanal: 'Inspección de vehículo',
  mantenimiento: 'Reporte de mantenimiento',
  crear_ruta: 'Ruta',
  conduce_transportista: 'Conduce (salida de material)',
  conduce_simple: 'Conduce',
  conduce_entrega: 'Entrega de conduce',
  conduce_estado_op: 'Estado del conduce',
  conduce_entregado: 'Conduce entregado',
  conduce_confirmar: 'Confirmación de recepción',
  mensaje_enviar: 'Mensaje',
  compra_ferreteria: 'Compra en ferretería',
  entrada_ferreteria_confirmar: 'Entrada de ferretería',
  parada_avanzar: 'Avance de parada',
  ruta_estado: 'Estado de ruta',
  ruta_agregar_parada: 'Parada agregada',
  ruta_cambiar_destino: 'Cambio de destino',
  conduce_vincular_parada: 'Conduce en parada',
  devolucion_chofer: 'Devolución de material',
  conduce_firmar_receptor: 'Firma de recepción',
  conduce_recepcion: 'Recepción de conduce',
  conduce_transf_aceptar: 'Aceptar transferencia de conduce',
  recepcion_rechazar: 'Rechazo de recepción',
  rrhh_asignar_item: 'Asignación de item',
  rrhh_asignacion_estado: 'Cambio de asignación',
  inv_salida: 'Salida de material',
  inv_entrada: 'Entrada de material',
  inv_conteo: 'Conteo de inventario',
  inv_devolucion_obra: 'Devolución de obra',
  accidente_vehiculo: 'Reporte de accidente',
  dano_vehiculo: 'Reporte de daño',
  multa_conductor: 'Multa',
  aviso_novedad_vehiculo: 'Aviso de vehículo',
};
const BORRADOR_LABEL: Record<string, string> = {
  parte: 'Bitácora del día',
  incidente: 'Reporte de incidente',
  cl_liberacion: 'Checklist de liberación',
  orden_trabajo: 'Orden de trabajo',
  cartilla: 'Cartilla de acero',
  checklist: 'Checklist de vehículo',
  vehiculo: 'Vehículo',
  conductor: 'Conductor',
  combustible: 'Registrar combustible',
  conduce_externo: 'Conduce externo',
  recibir: 'Recepción de conduce',
  solicitud_pedir: 'Requisición de materiales',
};

const RESUME_POR_CLAVE = new Set(['parte', 'incidente', 'cl_liberacion', 'orden_trabajo', 'cartilla']);

/**
 * V1 — "Documentación en proceso" reutilizable por módulo: une los borradores de
 * Dexie (formularios a medio llenar) con los envíos aún en la cola del outbox
 * (capturados pero sin confirmar por el servidor). Alimenta la sección de "Mis
 * bitácoras", los accesos dentro de cada hub y los contadores del home.
 */
@Injectable({ providedIn: 'root' })
export class EnProcesoService {
  private sync = inject(SyncService);

  private _counts = signal<Record<string, number>>({});
  counts = this._counts.asReadonly();

  constructor() {
    // Se refresca solo con cada cambio del outbox (encolar/drenar/error).
    effect(() => {
      this.sync.changed();
      void this.refresh();
    });
  }

  /** Recalcula los contadores por módulo (para los badges del home/hub). */
  async refresh(): Promise<void> {
    const [bitacora, flota, inventario, compras] = await Promise.all([
      this.list('bitacora'),
      this.list('flota'),
      this.list('inventario'),
      this.list('compras'),
    ]);
    this._counts.set({
      bitacora: bitacora.length,
      flota: flota.length,
      inventario: inventario.length,
      compras: compras.length,
    });
  }

  async count(modulo: EnProcesoModulo): Promise<number> {
    return (await this.list(modulo)).length;
  }

  /**
   * Y10 — lista global (todos los módulos con "documentación en proceso"), sin
   * duplicados. Para la pantalla /en-proceso cuando no se filtra por módulo.
   */
  async listAll(): Promise<EnProcesoItem[]> {
    const [bitacora, flota, inventario, compras] = await Promise.all([
      this.list('bitacora'),
      this.list('flota'),
      this.list('inventario'),
      this.list('compras'),
    ]);
    const seen = new Set<string>();
    const merged: EnProcesoItem[] = [];
    for (const it of [...bitacora, ...flota, ...inventario, ...compras]) {
      const key = `${it.kind}:${it.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(it);
    }
    return merged.sort((a, b) => b.updated_at - a.updated_at);
  }

  /** Borradores + envíos pendientes del módulo, más recientes primero. */
  async list(modulo: EnProcesoModulo): Promise<EnProcesoItem[]> {
    const borradorTipos = new Set(BORRADOR_TIPOS[modulo]);
    const outboxTipos = new Set(OUTBOX_TIPOS[modulo]);
    const [drafts, ops] = await Promise.all([
      db.borradores.toArray(),
      db.outbox.where('estado').anyOf('pending', 'syncing', 'error').toArray(),
    ]);

    const items: EnProcesoItem[] = [];
    for (const b of drafts) {
      if (!b.tipo || !borradorTipos.has(b.tipo)) continue;
      items.push({
        kind: 'borrador',
        id: b.clave,
        tipo: b.tipo,
        etiqueta: b.etiqueta || BORRADOR_LABEL[b.tipo] || 'Documento sin enviar',
        updated_at: b.updated_at,
        ruta: b.ruta,
        resumePorClave: RESUME_POR_CLAVE.has(b.tipo),
      });
    }
    for (const op of ops) {
      if (!outboxTipos.has(op.tipo_op)) continue;
      items.push({
        kind: 'envio',
        id: op.id,
        tipo: op.tipo_op,
        etiqueta: OP_LABEL[op.tipo_op] || 'Envío pendiente',
        updated_at: op.created_local,
        estado: op.estado === 'error' ? 'error' : 'enviando',
        error: op.error_msg,
        op,
      });
    }
    return items.sort((a, b) => b.updated_at - a.updated_at);
  }
}
