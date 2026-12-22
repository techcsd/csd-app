import { inject, Injectable, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { UserContextService } from './user-context.service';
import { CatalogService } from '../sync/catalog.service';
import { SyncService, throwSyncError } from '../sync/sync.service';
import { outboxPorTipo } from '../db/app-db';
import { AlquilerContratoApp, AlquilerDia, AlquilerDiaResumen, AlquilerReporteForm } from '../models/alquiler.model';
import { rutaTalonario } from '../util/alquiler.util';

const BUCKET = 'alquiler';

/** Un reporte del día que todavía no salió del teléfono (outbox). */
export interface AlquilerPendiente {
  opId: string;
  contratoId: string;
  fecha: string;
  tipo: 'reporte' | 'combustible' | 'confirmar';
}

/**
 * EM10 — Alquiler de maquinaria (app). Lectura por RPC (`alquiler_mis_contratos`; el usuario externo NO puede leer las
 * tablas: política restrictiva em10_externo_fuera). Escrituras por OUTBOX con client UUID (idempotente en el servidor):
 *  · `alquiler_reporte`      → `alquiler_reporte_guardar` (la foto del talonario sube antes al bucket privado `alquiler`)
 *  · `alquiler_combustible`  → `alquiler_combustible_registrar`
 *  · `alquiler_confirmar`    → `alquiler_reporte_confirmar` (supervisor del cliente)
 * tipo_op únicos y registrados en el arranque (bootLazy de app.config.ts).
 */
@Injectable({ providedIn: 'root' })
export class AlquilerService {
  private supabase = inject(SupabaseService);
  private catalog = inject(CatalogService);
  private sync = inject(SyncService);
  private ctx = inject(UserContextService);

  private _contratos = signal<AlquilerContratoApp[]>([]);
  contratos = this._contratos.asReadonly();
  /** Fallo de la última consulta (distingue «no tienes máquinas» de «no pudimos cargar»). */
  private _fallo = signal(false);
  fallo = this._fallo.asReadonly();

  constructor() {
    this.registrarHandlers();
  }

  /** ¿Ve todos los contratos y no tiene tope de 7 días? (personal de CSD con el módulo). */
  get esGestor(): boolean {
    return this.ctx.esAdmin() || (this.ctx.hasModulo('alquiler') && !this.ctx.esAlquilerExterno());
  }

  private claveContratos(): string {
    return `alquiler_mis_contratos:${this.ctx.profile()?.id ?? ''}`;
  }

  /** «Mis máquinas alquiladas». Cache-then-network: sin señal muestra lo último que bajó. */
  async cargar(): Promise<AlquilerContratoApp[]> {
    const r = await this.catalog.refreshDetailed<AlquilerContratoApp[]>(this.claveContratos(), async () => {
      const { data, error } = await this.supabase.client.rpc('alquiler_mis_contratos');
      if (error) throw new Error(error.message);
      return ((data as AlquilerContratoApp[] | null) ?? []).map(normalizarContrato);
    });
    this._fallo.set(r.failed && !r.data);
    const lista = r.data ?? [];
    this._contratos.set(lista);
    this.actualizarMarca(lista);
    return lista;
  }

  /**
   * Un chofer nuestro asignado como operador no tiene el módulo `alquiler`: la tarjeta de Inicio aparece si el servidor le
   * devuelve algún contrato. Se recuerda en el perfil (signal) para que el menú la pinte sin esperar.
   */
  async refrescarTarjeta(): Promise<void> {
    if (this.ctx.hasModulo('alquiler') || this.ctx.alquilerAsignado()) return;
    try {
      const cache = await this.catalog.read<AlquilerContratoApp[]>(this.claveContratos());
      if (cache?.length) this.ctx.marcarAlquilerAsignado(true);
      await this.cargar();
    } catch {
      /* best-effort: sin señal, el menú queda como estaba */
    }
  }

  private actualizarMarca(lista: AlquilerContratoApp[]): void {
    this.ctx.marcarAlquilerAsignado(lista.length > 0);
  }

  contrato(id: string): AlquilerContratoApp | null {
    return this._contratos().find((c) => c.id === id) ?? null;
  }

  /**
   * Reportes completos de un contrato (para corregir el día y para el supervisor). Usa `alquiler_mis_reportes` si el
   * servidor ya lo tiene (pedido en sql-para-sgc/2026-12-22-em10-app-lectura-reportes.sql); si no, degrada al resumen de
   * `alquiler_mis_contratos` (estado, horas, nota, foto) y la corrección parte de cero con el horómetro propuesto.
   */
  async reportes(contrato: AlquilerContratoApp): Promise<{ dias: AlquilerDia[]; completo: boolean }> {
    try {
      const { data, error } = await this.supabase.client.rpc('alquiler_mis_reportes', { p_contrato: contrato.id, p_dias: 14 });
      if (!error && Array.isArray(data)) return { dias: data as AlquilerDia[], completo: true };
    } catch {
      /* sin la RPC o sin señal: degrada */
    }
    return { dias: contrato.reportes as AlquilerDia[], completo: false };
  }

  /** URL firmada (1 h) de la foto del talonario. El bucket `alquiler` es privado. */
  async fotoUrl(path: string): Promise<string | null> {
    try {
      const { data, error } = await this.supabase.client.storage.from(BUCKET).createSignedUrl(path, 3600);
      return error ? null : (data?.signedUrl ?? null);
    } catch {
      return null;
    }
  }

  /**
   * Envía el reporte del día por el outbox. `foto` es el talonario (opcional: sin foto sale igual y queda «falta foto»).
   * Corregir el día = el mismo contrato+fecha con otro client_uuid: el servidor lo guarda como versión nueva.
   */
  async enviarReporte(f: AlquilerReporteForm, foto: Blob | null): Promise<string> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();
    const path = foto ? rutaTalonario(f.contratoId, f.fecha, crypto.randomUUID()) : null;
    await this.sync.enqueue({
      id,
      tipo_op: 'alquiler_reporte',
      capturado_en,
      payload: {
        client_uuid: id,
        contrato_id: f.contratoId,
        fecha: f.fecha,
        hora_inicio: f.horaInicio,
        hora_fin: f.horaFin,
        almuerzo_min: f.almuerzoMin,
        horometro_inicio: f.horometroInicio,
        horometro_fin: f.horometroFin,
        que_hizo: f.queHizo.trim(),
        talonario_numero: f.talonarioNumero.trim() || null,
        galones: f.galones,
        motivo_exceso: f.motivoExceso.trim() || null,
      },
      fotos: foto && path ? [{ id: `${id}:talonario`, bucket: BUCKET, path, slot: 'talonario', blob: foto }] : [],
      resumen: { tipo: 'alquiler_reporte', capturado_en, fecha: f.fecha },
    });
    return id;
  }

  /** Combustible del día (registro aparte del reporte; no entra al combustible de Flota). */
  async enviarCombustible(input: { contratoId: string; fecha: string; galones: number; pagadoPor: 'cliente' | 'csd'; nota: string }): Promise<string> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();
    await this.sync.enqueue({
      id,
      tipo_op: 'alquiler_combustible',
      capturado_en,
      payload: {
        contrato_id: input.contratoId,
        fecha: input.fecha,
        galones: input.galones,
        pagado_por: input.pagadoPor,
        nota: input.nota.trim() || null,
      },
      fotos: [],
      resumen: { tipo: 'alquiler_combustible', capturado_en, fecha: input.fecha },
    });
    return id;
  }

  /** Supervisor del cliente: «Confirmo lo reportado» (idempotente por su propia naturaleza). */
  async confirmar(reporteId: string, contratoId: string, fecha: string): Promise<void> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();
    await this.sync.enqueue({
      id,
      tipo_op: 'alquiler_confirmar',
      capturado_en,
      payload: { reporte_id: reporteId, contrato_id: contratoId, fecha },
      fotos: [],
      resumen: { tipo: 'alquiler_confirmar', capturado_en, fecha },
    });
  }

  /** Lo que sigue en cola en este teléfono (para marcar «Por enviar» en el historial). */
  async pendientes(contratoId: string): Promise<AlquilerPendiente[]> {
    // tipo_op no está indexado en Dexie: outboxPorTipo filtra por tipo (regla del repo).
    const ops = (await Promise.all(['alquiler_reporte', 'alquiler_combustible', 'alquiler_confirmar'].map((t) => outboxPorTipo(t)))).flat();
    return ops
      .filter((o) => o.payload['contrato_id'] === contratoId)
      .map((o) => ({
        opId: o.id,
        contratoId,
        fecha: String(o.payload['fecha'] ?? ''),
        tipo: o.tipo_op === 'alquiler_reporte' ? 'reporte' : o.tipo_op === 'alquiler_combustible' ? 'combustible' : 'confirmar',
      }));
  }

  async invalidarCache(): Promise<void> {
    await this.catalog.invalidate(this.claveContratos());
  }

  private registrarHandlers(): void {
    this.sync.register('alquiler_reporte', async (p, fotos) => {
      const { error } = await this.supabase.client.rpc('alquiler_reporte_guardar', {
        p_client_uuid: p['client_uuid'],
        p_contrato: p['contrato_id'],
        p_fecha: p['fecha'],
        p_hora_inicio: p['hora_inicio'],
        p_hora_fin: p['hora_fin'],
        p_almuerzo_min: p['almuerzo_min'],
        p_horometro_inicio: p['horometro_inicio'],
        p_horometro_fin: p['horometro_fin'],
        p_que_hizo: p['que_hizo'],
        p_talonario_numero: p['talonario_numero'] ?? null,
        p_talonario_foto_path: fotos['talonario'] ?? null,
        p_galones: p['galones'] ?? null,
        p_motivo_exceso: p['motivo_exceso'] ?? null,
      });
      if (error) throwSyncError(error);
      void this.invalidarCache();
    });

    this.sync.register('alquiler_combustible', async (p) => {
      const { error } = await this.supabase.client.rpc('alquiler_combustible_registrar', {
        p_contrato: p['contrato_id'],
        p_fecha: p['fecha'],
        p_galones: p['galones'],
        p_pagado_por: p['pagado_por'] ?? 'cliente',
        p_foto_path: null,
        p_nota: p['nota'] ?? null,
      });
      if (error) throwSyncError(error);
    });

    this.sync.register('alquiler_confirmar', async (p) => {
      const { error } = await this.supabase.client.rpc('alquiler_reporte_confirmar', { p_id: p['reporte_id'] });
      if (error) throwSyncError(error);
      void this.invalidarCache();
    });
  }
}

/** El servidor manda numéricos como número o texto según la versión de PostgREST: se normalizan una vez. */
function normalizarContrato(c: AlquilerContratoApp): AlquilerContratoApp {
  const n = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
  return {
    ...c,
    horometro_entrega: Number(c.horometro_entrega),
    ultimo_horometro: n(c.ultimo_horometro),
    reportes: (c.reportes ?? []).map((r): AlquilerDiaResumen => ({ ...r, horas: n(r.horas) })),
  };
}
