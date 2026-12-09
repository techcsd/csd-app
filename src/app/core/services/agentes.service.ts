import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import {
  Agente,
  AgenteAccion,
  AgenteAprobacion,
  AgenteEvento,
  AgenteHallazgo,
  AgenteInformeDiario,
  IngenieroTarea,
} from '../models/agentes.model';

/**
 * DF3 (PROMPT 129) — cliente de solo lectura (+ 2 RPC de decisión) para la
 * infraestructura de agentes del SGC. Gate real = RLS del servidor
 * (`sgc.is_admin() or sgc.es_tecnologia()`); la app solo decide si pinta el tile
 * (mismo patrón que el resto de la consola de Tecnología, CO8).
 */
@Injectable({ providedIn: 'root' })
export class AgentesService {
  private supabase = inject(SupabaseService);

  async listarAgentes(): Promise<Agente[]> {
    const { data, error } = await this.supabase.client.from('agentes').select('*').order('clave');
    if (error) throw new Error(error.message);
    return (data ?? []) as Agente[];
  }

  /**
   * EB F5 — tareas recientes del Ingeniero/Guardián (solo lectura). La RLS de la tabla es `is_admin()`:
   * quien no es admin recibe []. Si el contrato aún no está desplegado, degrada a [].
   */
  async tareasIngeniero(): Promise<IngenieroTarea[]> {
    const { data, error } = await this.supabase.client
      .from('agente_ingeniero_tareas')
      .select('id, titulo, estado, repo, origen, severidad, zona_roja, pr_url, motivo, updated_at')
      .order('updated_at', { ascending: false })
      .limit(20);
    if (error) return [];
    return (data ?? []) as IngenieroTarea[];
  }

  /** Último evento de cada agente (estado en vivo + "última acción"). */
  async ultimosEventos(): Promise<AgenteEvento[]> {
    const { data, error } = await this.supabase.client
      .from('agente_eventos')
      .select('*')
      .order('creado_en', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []) as AgenteEvento[];
  }

  async hallazgosAbiertos(): Promise<AgenteHallazgo[]> {
    const { data, error } = await this.supabase.client
      .from('agente_hallazgos')
      .select('*')
      .in('estado', ['abierto', 'en_progreso'])
      .order('creado_en', { ascending: false })
      .limit(200); // EG9 — el resumen agrupa: con 50 se cortaban los repetidos (21 + 11 + …)
    if (error) throw new Error(error.message);
    return (data ?? []) as AgenteHallazgo[];
  }

  // ── EG9 — «Ocultar resumen», recordado por persona ───────────────────────────────────────────────
  /**
   * Misma preferencia que la web: `usuario_preferencias.oficina_prefs` vía `mi_oficina_prefs()` /
   * `set_mi_oficina_pref(clave, 'true'|'false')`, clave `resumen_oculto_<ámbito>` (166-F10). Si esas RPC aún no
   * existen en el servidor, se usa `localStorage` y, cuando existan, se migra solo.
   */
  async resumenOculto(ambitos: string[]): Promise<boolean> {
    const local = this.leerOcultoLocal();
    try {
      const { data, error } = await this.supabase.client.rpc('mi_oficina_prefs');
      if (error) throw new Error(error.message);
      const prefs = (data ?? {}) as Record<string, string>;
      const claves = ambitos.map((a) => `resumen_oculto_${a}`);
      const conValor = claves.filter((k) => k in prefs);
      if (conValor.length) return conValor.every((k) => prefs[k] === 'true');
      // El servidor no tiene valor todavía: si había uno local, se migra.
      if (local !== null) void this.setResumenOculto(local, ambitos);
      return local ?? false;
    } catch {
      return local ?? false;
    }
  }

  async setResumenOculto(oculto: boolean, ambitos: string[]): Promise<void> {
    this.guardarOcultoLocal(oculto);
    try {
      await Promise.all(
        ambitos.map((a) =>
          this.supabase.client.rpc('set_mi_oficina_pref', { p_clave: `resumen_oculto_${a}`, p_valor: String(oculto) }),
        ),
      );
    } catch {
      /* sin RPC / sin red: queda en local y se migra después */
    }
  }

  private leerOcultoLocal(): boolean | null {
    try {
      const v = localStorage.getItem('csd-resumen-oculto');
      return v === null ? null : v === 'true';
    } catch {
      return null;
    }
  }

  private guardarOcultoLocal(v: boolean): void {
    try {
      localStorage.setItem('csd-resumen-oculto', String(v));
    } catch {
      /* best-effort */
    }
  }

  /**
   * EH5 — «Los agentes revisan en el servidor»: fecha de la última corrida buena de cualquier job de agente
   * (RPC `agentes_ultimas_corridas`, solo admin/tecnología). Tolerante: sin RPC o sin permiso → null (no se pinta nada).
   */
  async ultimaCorridaServidor(): Promise<string | null> {
    try {
      const { data, error } = await this.supabase.client.rpc('agentes_ultimas_corridas');
      if (error || !Array.isArray(data)) return null;
      const fechas = (data as { ultima_ok: string | null }[]).map((r) => r.ultima_ok).filter((x): x is string => !!x);
      return fechas.length ? fechas.sort().at(-1)! : null;
    } catch {
      return null;
    }
  }

  /** "Lo que arreglaron solos" — últimas acciones Nivel 2 ejecutadas. */
  async accionesRecientes(): Promise<AgenteAccion[]> {
    const { data, error } = await this.supabase.client
      .from('agente_acciones')
      .select('*')
      .order('creado_en', { ascending: false })
      .limit(30);
    if (error) throw new Error(error.message);
    return (data ?? []) as AgenteAccion[];
  }

  async aprobacionesPendientes(): Promise<AgenteAprobacion[]> {
    const { data, error } = await this.supabase.client
      .from('agente_aprobaciones')
      .select('*')
      .eq('estado', 'pendiente')
      .order('creado_en', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as AgenteAprobacion[];
  }

  async informeDeHoy(): Promise<AgenteInformeDiario | null> {
    const hoy = new Date().toISOString().slice(0, 10);
    const { data, error } = await this.supabase.client
      .from('agente_informes_diarios')
      .select('*')
      .eq('fecha', hoy)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as AgenteInformeDiario) ?? null;
  }

  async costoHoyTotal(): Promise<{ costo_hoy: number; tope_diario: number } | null> {
    const { data, error } = await this.supabase.client.rpc('agentes_costo_hoy_total');
    if (error) throw new Error(error.message);
    const fila = Array.isArray(data) ? data[0] : data;
    return fila ?? null;
  }

  /** "Aprobar para dev" nunca mezcla a main — solo marca el estado (regla 18, lo hace Xaviel en GitHub). */
  async decidirAprobacion(id: string, decision: 'aprobada' | 'ajuste' | 'descartada', nota?: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('decidir_agente_aprobacion', {
      p_id: id,
      p_decision: decision,
      p_nota: nota ?? null,
    });
    if (error) throw new Error(error.message);
  }

  /** "Deshacer" solo marca la acción como deshecha — si fue una notificación ya enviada, NO la retira (el servidor no finge revertir lo irreversible). */
  async deshacerAccion(id: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('deshacer_agente_accion', { p_id: id });
    if (error) throw new Error(error.message);
  }

  /** Realtime (mismo patrón que mensajes.service.ts) — nuevo evento de cualquier agente. Devuelve el "unsubscribe". */
  suscribirEventos(onInsert: () => void): () => void {
    const channel = this.supabase.client
      .channel(`agente-eventos-app-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'sgc', table: 'agente_eventos' }, () => onInsert())
      .subscribe();
    return () => {
      void this.supabase.client.removeChannel(channel);
    };
  }
}
