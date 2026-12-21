import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { CompaService } from './compa.service';
import { leerErrorEdge } from '../util/error-edge.util';
import { normalizarResultadoVoz, ResultadoVoz } from '../util/reporte-voz.util';

/** EL2 — resultado de convertir la nota de voz en texto + campos del reporte (con señal). */
export type ProcesoVoz =
  | { ok: true; transcripcion: string; resultado: ResultadoVoz | null }
  | { ok: false; causa: 'sin_conexion' | 'no_configurado' | 'vacio' | 'servicio' | 'sin_saldo'; mensaje: string };

/**
 * EL2 — «Cuéntalo con tu voz» en Reportar. Con señal: `transcribe-now` (mismo servicio de la grabadora/Compa) →
 * edge `reporte-desde-voz` (contrato de SGC: entrada `{texto}`, JWT del usuario) → tipo/asunto/descripción/resumen.
 * NUNCA lanza: devuelve la causa en palabras simples; la persona siempre puede escribir o enviar solo el audio.
 * Sin señal o sin consentimiento de IA no se llama aquí: el reporte sale por el outbox con el audio.
 */
@Injectable({ providedIn: 'root' })
export class ReporteVozService {
  private supabase = inject(SupabaseService);
  private compa = inject(CompaService);

  async procesar(blob: Blob): Promise<ProcesoVoz> {
    const t = await this.compa.transcribir(blob);
    if (!t.ok) {
      const m: Record<string, string> = {
        no_configurado: 'La transcripción no está disponible ahora. Tu nota se enviará igual y la escuchamos.',
        sin_conexion: 'No hay señal para entender tu nota ahora. Se enviará y se llenará sola cuando llegue.',
        vacio: 'No se entendió la nota. Puedes grabarla de nuevo o escribir.',
        servicio: 'No pudimos entender tu nota ahora. Se enviará igual y la escuchamos.',
      };
      return { ok: false, causa: t.causa as 'sin_conexion' | 'no_configurado' | 'vacio' | 'servicio', mensaje: m[t.causa] ?? m['servicio'] };
    }
    // Con la transcripción en mano, pedimos que la IA llene los campos. Si falla, la transcripción igual sirve (EL2c).
    try {
      const { data, error } = await this.supabase.client.functions.invoke('reporte-desde-voz', { body: { texto: t.texto } });
      if (error) {
        const e = await leerErrorEdge(error);
        if (e.codigo === 'stt_sin_saldo') return { ok: false, causa: 'sin_saldo', mensaje: e.mensaje };
        return { ok: true, transcripcion: t.texto, resultado: null };
      }
      return { ok: true, transcripcion: t.texto, resultado: normalizarResultadoVoz(data) };
    } catch {
      return { ok: true, transcripcion: t.texto, resultado: null };
    }
  }
}
