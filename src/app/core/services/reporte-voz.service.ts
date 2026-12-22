import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { leerErrorEdge } from '../util/error-edge.util';
import { causaDeFalloVoz, conReintentos, extensionAudio, normalizarResultadoVoz, ResultadoVoz } from '../util/reporte-voz.util';

/** EL2 — resultado de convertir la nota de voz en texto + campos del reporte (con señal). */
export type ProcesoVoz =
  | { ok: true; transcripcion: string; resultado: ResultadoVoz | null }
  | { ok: false; causa: 'sin_conexion' | 'no_configurado' | 'vacio' | 'servicio' | 'sin_saldo' | 'sin_consentimiento'; mensaje: string };

/**
 * EL2 — «Cuéntalo con tu voz» en Reportar. Con señal: `transcribe-now` (mismo servicio de la grabadora/Compa) →
 * edge `reporte-desde-voz` (contrato de SGC: entrada `{texto}`, JWT del usuario) → tipo/asunto/descripción/resumen.
 * NUNCA lanza: devuelve la causa en palabras simples; la persona siempre puede escribir o enviar solo el audio.
 * Sin señal o sin consentimiento de IA no se llama aquí: el reporte sale por el outbox con el audio.
 */
@Injectable({ providedIn: 'root' })
export class ReporteVozService {
  private supabase = inject(SupabaseService);

  async procesar(blob: Blob): Promise<ProcesoVoz> {
    const t = await this.transcribir(blob);
    if (!t.ok) {
      const m: Record<string, string> = {
        sin_consentimiento: 'Enviaremos tu nota tal cual y la escuchamos nosotros.',
        no_configurado: 'La transcripción no está disponible ahora. Tu nota se enviará igual y la escuchamos.',
        sin_conexion: 'No hay señal para entender tu nota ahora. Se enviará y se llenará sola cuando llegue.',
        vacio: 'No se entendió la nota. Puedes grabarla de nuevo o escribir.',
        servicio: 'No pudimos entender tu nota ahora. Se enviará igual y la escuchamos.',
      };
      return { ok: false, causa: t.causa, mensaje: m[t.causa] ?? m['servicio'] };
    }
    // Con la transcripción en mano, pedimos que la IA llene los campos. Si falla, la transcripción igual sirve (EL2c).
    // EM5 — la IA a veces falla por un instante: hasta 3 intentos antes de dejar «Resumen pendiente».
    const est: { sinSaldo: string | null } = { sinSaldo: null };
    const resultado = await conReintentos<ResultadoVoz>(async () => {
      const { data, error } = await this.supabase.client.functions.invoke('reporte-desde-voz', { body: { texto: t.texto } });
      if (error) {
        const e = await leerErrorEdge(error);
        if (e.codigo === 'stt_sin_saldo') {
          est.sinSaldo = e.mensaje;
          return 'parar';
        }
        return null;
      }
      return normalizarResultadoVoz(data);
    });
    if (est.sinSaldo) return { ok: false, causa: 'sin_saldo', mensaje: est.sinSaldo };
    return { ok: true, transcripcion: t.texto, resultado };
  }

  /** `transcribe-now` con la causa real del fallo (el consentimiento de IA lo decide el servidor, 403). Nunca lanza. */
  private async transcribir(blob: Blob): Promise<{ ok: true; texto: string } | { ok: false; causa: 'sin_consentimiento' | 'no_configurado' | 'sin_conexion' | 'servicio' | 'vacio' }> {
    try {
      const fd = new FormData();
      fd.append('file', blob, `nota.${extensionAudio(blob.type)}`);
      const { data, error } = await this.supabase.client.functions.invoke('transcribe-now', { body: fd });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const status = typeof ctx?.status === 'number' ? ctx.status : null;
        let codigo: string | null = null;
        try {
          const b = (await ctx?.clone().json()) as { error_code?: unknown; error?: unknown } | null;
          codigo = typeof b?.error_code === 'string' ? b.error_code : typeof b?.error === 'string' ? b.error : null;
        } catch {
          /* cuerpo no JSON */
        }
        return { ok: false, causa: causaDeFalloVoz(status, codigo) };
      }
      const texto = typeof (data as { text?: unknown } | null)?.text === 'string' ? ((data as { text: string }).text).trim() : '';
      return texto ? { ok: true, texto } : { ok: false, causa: 'vacio' };
    } catch {
      return { ok: false, causa: 'sin_conexion' };
    }
  }
}
