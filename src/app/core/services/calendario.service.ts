import { inject, Injectable } from '@angular/core';
import { db } from '../db/app-db';
import { SupabaseService } from './supabase.service';
import { esContratoAusente } from './mi-agente.service';
import { CuentaCalendario, EventoCalendario, normalizarRespuesta } from '../models/calendario.model';

export interface CalendarioResultado {
  eventos: EventoCalendario[];
  cuenta: CuentaCalendario;
  /** El servidor aún no tiene el calendario (contrato 174 sin aplicar en ese entorno). */
  noDisponible: boolean;
  /** Falló la consulta; `eventos` viene de la caché offline. */
  fromCache: boolean;
  failed: boolean;
}

/**
 * EK2 — calendario de la app. Solo LEE (espejo de Google en solo lectura + capas SGC y agente)
 * desde `calendario_mis_eventos`, con caché offline en Dexie. «Sincronizar ahora» pide a la
 * edge `calendario-sync` que traiga lo último de Google de esta persona.
 */
@Injectable({ providedIn: 'root' })
export class CalendarioService {
  private supabase = inject(SupabaseService);

  async eventos(desde: Date, hasta: Date): Promise<CalendarioResultado> {
    try {
      const { data, error } = await this.supabase.client.rpc('calendario_mis_eventos', {
        p_desde: desde.toISOString(),
        p_hasta: hasta.toISOString(),
      });
      if (error) {
        if (esContratoAusente(error)) return { eventos: [], cuenta: { estado: 'desconocido', ultimo_sync: null }, noDisponible: true, fromCache: false, failed: false };
        throw error;
      }
      const r = normalizarRespuesta(data);
      r.cuenta = await this.estadoCuenta(r.cuenta);
      await this.guardarCache(r.eventos);
      return { ...r, noDisponible: false, fromCache: false, failed: false };
    } catch {
      const cache = await this.leerCache(desde, hasta);
      return { eventos: cache, cuenta: { estado: 'desconocido', ultimo_sync: null }, noDisponible: false, fromCache: true, failed: cache.length === 0 };
    }
  }

  /** Estado de la cuenta de Google (`calendario_mi_estado`); si falla, deja lo que haya. */
  private async estadoCuenta(actual: CuentaCalendario): Promise<CuentaCalendario> {
    try {
      const { data, error } = await this.supabase.client.rpc('calendario_mi_estado');
      if (error || !data) return actual;
      const o = data as { estado?: string; ultimo_sync?: string | null };
      const ok = ['conectado', 'no_empresa', 'sin_permiso', 'error'].includes(String(o.estado));
      return { estado: ok ? (o.estado as CuentaCalendario['estado']) : 'desconocido', ultimo_sync: o.ultimo_sync ?? null };
    } catch {
      return actual;
    }
  }

  /** Pide sincronizar YA. Devuelve false si la edge no existe/no responde (el cron de 5 min sigue). */
  async sincronizarAhora(): Promise<boolean> {
    try {
      const { error } = await this.supabase.client.functions.invoke('calendario-sync', { body: { ahora: true } });
      return !error;
    } catch {
      return false;
    }
  }

  /** Avisa cuando cambia algo en el espejo (Google → SGC) para refrescar con la app abierta. */
  suscribir(onChange: () => void): () => void {
    const channel = this.supabase.client
      .channel(`calendario-app-${globalThis.crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'sgc', table: 'calendario_eventos' }, () => onChange())
      .subscribe();
    return () => {
      void this.supabase.client.removeChannel(channel);
    };
  }

  private async guardarCache(eventos: EventoCalendario[]): Promise<void> {
    try {
      await db.transaction('rw', db.calendario_cache, async () => {
        await db.calendario_cache.clear();
        await db.calendario_cache.bulkPut(eventos.map((e) => ({ id: e.id, inicio: e.inicio, fin: e.fin, data: e })));
      });
    } catch {
      /* IndexedDB roto: sin caché, la pantalla sigue online */
    }
  }

  private async leerCache(desde: Date, hasta: Date): Promise<EventoCalendario[]> {
    try {
      const filas = await db.calendario_cache.where('inicio').between(desde.toISOString(), hasta.toISOString(), true, true).toArray();
      return filas.map((f) => f.data as EventoCalendario);
    } catch {
      return [];
    }
  }
}
