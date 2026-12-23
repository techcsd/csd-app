// Lógica pura de mensajería (borrado suave, vista previa, filtros de la bandeja, recibos).
import type { Conversacion, Mensaje, Recibo } from './mensajes.service';

export type ChipBandeja = 'todos' | 'no_leidos' | 'grupos' | 'obras';
export type EstadoUltimo = 'enviado' | 'entregado' | 'leido';

/** ¿El mensaje fue borrado (borrado suave del servidor)? */
export function esBorrado(m: Pick<Mensaje, 'deleted_at'>): boolean {
  return !!m.deleted_at;
}

/**
 * Un mensaje borrado nunca muestra contenido ni adjunto, venga de donde venga
 * (listar_mensajes ya lo enmascara; Realtime directo NO). Defensa en el cliente.
 */
export function aplicarBorrado(m: Mensaje): Mensaje {
  if (!m.deleted_at) return m;
  return {
    ...m,
    tipo: 'texto',
    contenido: null,
    archivo_path: null,
    archivo_nombre: null,
    archivo_mime: null,
    archivo_size: null,
    duracion_seg: null,
  };
}

/** Texto de la fila de la bandeja: «Mensaje eliminado» cuando el último fue borrado. */
export function previaConversacion(c: Pick<Conversacion, 'ultimo_mensaje' | 'ultimo_deleted_at'>, t: (k: string) => string): string | null {
  if (c.ultimo_deleted_at) return t('Mensaje eliminado');
  return c.ultimo_mensaje;
}

/** Obras (únicas, por nombre) que aparecen en la bandeja. */
export function obrasDe(list: Pick<Conversacion, 'proyecto_id' | 'proyecto_nombre'>[]): { id: string; nombre: string }[] {
  const m = new Map<string, string>();
  for (const c of list) {
    if (c.proyecto_id && !m.has(c.proyecto_id)) m.set(c.proyecto_id, c.proyecto_nombre ?? '');
  }
  return [...m].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Filtro de la bandeja: chip (Todos/No leídos/Grupos/Obras) + obra concreta + texto. */
export function filtrarConversaciones(
  list: Conversacion[],
  o: { chip: ChipBandeja; obraId: string | null; q: string; texto: (c: Conversacion) => string },
): Conversacion[] {
  const q = o.q.trim().toLowerCase();
  return list.filter((c) => {
    if (o.chip === 'grupos' && c.tipo !== 'grupo') return false;
    if (o.chip === 'no_leidos' && !(c.no_leidos > 0)) return false;
    if (o.chip === 'obras') {
      if (!c.proyecto_id) return false;
      if (o.obraId && c.proyecto_id !== o.obraId) return false;
    }
    if (q && !o.texto(c).toLowerCase().includes(q)) return false;
    return true;
  });
}

/**
 * Estado de entrega/lectura de MI último mensaje (en grupo exige a TODOS los demás).
 * Sin cursores conocidos → solo «enviado».
 */
export function estadoUltimo(recibos: Recibo[], ultimoAt: string | null): EstadoUltimo {
  if (!ultimoAt || !recibos.length) return 'enviado';
  const t = new Date(ultimoAt).getTime();
  if (recibos.every((r) => r.last_read_at && new Date(r.last_read_at).getTime() >= t)) return 'leido';
  if (recibos.every((r) => r.last_delivered_at && new Date(r.last_delivered_at).getTime() >= t)) return 'entregado';
  return 'enviado';
}

/** ¿El último mensaje de la conversación es mío (y no está borrado)? */
export function ultimoEsMio(c: Pick<Conversacion, 'ultimo_autor_id' | 'ultimo_deleted_at'> & { tipo?: string }, yo: string | null | undefined): boolean {
  // «Mi agente»: sus mensajes se guardan con autor_id = el usuario (remitente_agente), pero NO son míos: sin check.
  if (c.tipo === 'agente') return false;
  return !!yo && !c.ultimo_deleted_at && c.ultimo_autor_id === yo;
}

/** Usuarios en línea (presencia) sin contarme a mí. */
export function enLineaOtros(ids: string[], yo: string): string[] {
  return [...new Set(ids)].filter((i) => i !== yo);
}
