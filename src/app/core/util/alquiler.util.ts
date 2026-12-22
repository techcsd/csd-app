import { AlquilerContratoApp, AlquilerReporteForm } from '../models/alquiler.model';

/** EM10 — reglas del reporte diario de alquiler. Espejo de `sgc.alquiler_reporte_guardar` (el servidor manda). */
export const ALQUILER_MAX_DIAS_ATRAS = 7;
export const ALQUILER_HORAS_EXCESO = 16;
export const ALQUILER_ALMUERZO_DEFAULT_MIN = 60;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Fecha local YYYY-MM-DD (no UTC: el día del operador es el de su reloj). */
export function fechaLocalISO(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Suma `dias` (puede ser negativo) a una fecha YYYY-MM-DD sin saltos por huso horario. */
export function sumarDias(iso: string, dias: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return fechaLocalISO(new Date(y, m - 1, d + dias));
}

/** Minutos desde medianoche de 'HH:MM' (o 'HH:MM:SS'); null si no es una hora válida. */
export function minutosDe(hora: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec((hora ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

/** 'HH:MM' desde 'HH:MM:SS' (lo que devuelve el servidor). */
export function recortarHora(hora: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec((hora ?? '').trim());
  return m ? `${pad(Number(m[1]))}:${m[2]}` : '';
}

export interface ResumenDia {
  horasHorometro: number | null;
  horasReloj: number | null;
}

/** «7.5 h de horómetro · 8.5 h de reloj». Reloj = fin - inicio - almuerzo; null si falta algo. */
export function resumenDia(
  f: Pick<AlquilerReporteForm, 'horaInicio' | 'horaFin' | 'almuerzoMin' | 'horometroInicio' | 'horometroFin'>,
): ResumenDia {
  const ini = minutosDe(f.horaInicio);
  const fin = minutosDe(f.horaFin);
  const reloj = ini !== null && fin !== null && fin > ini ? Math.max(0, fin - ini - (f.almuerzoMin || 0)) / 60 : null;
  const horo =
    f.horometroInicio !== null && f.horometroFin !== null && f.horometroFin >= f.horometroInicio
      ? Math.round((f.horometroFin - f.horometroInicio) * 10) / 10
      : null;
  return { horasHorometro: horo, horasReloj: reloj === null ? null : Math.round(reloj * 10) / 10 };
}

/** Horas con un decimal y punto, como lo muestra la maqueta ("7.5"). */
export function fmtHoras(h: number | null): string {
  return h === null ? '—' : (Math.round(h * 10) / 10).toFixed(1);
}

/** El horómetro inicial propuesto: el final del día anterior (último reporte), o el de entrega. */
export function horometroPropuesto(c: Pick<AlquilerContratoApp, 'ultimo_horometro' | 'horometro_entrega'>): number {
  return c.ultimo_horometro ?? c.horometro_entrega;
}

export type CampoAlquiler = 'fecha' | 'hora_inicio' | 'hora_fin' | 'horometro_inicio' | 'horometro_fin' | 'que_hizo' | 'motivo_exceso' | 'galones';
export interface ErrorAlquiler {
  campo: CampoAlquiler;
  texto: string;
}

/**
 * Validaciones del servidor replicadas en el cliente: no futuro, máx. 7 días atrás (el personal de CSD con el
 * módulo no tiene tope), antes del inicio del contrato, final >= inicial, más de 16 h pide motivo.
 * Devuelve el PRIMER error (un campo a la vez, como el resto de formularios de la app) o null.
 */
export function validarReporte(
  f: AlquilerReporteForm,
  opts: { hoy?: string; desdeContrato?: string | null; sinTope?: boolean } = {},
): ErrorAlquiler | null {
  const hoy = opts.hoy ?? fechaLocalISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return { campo: 'fecha', texto: 'Elige el día del reporte.' };
  if (f.fecha > hoy) return { campo: 'fecha', texto: 'No se pueden reportar días futuros.' };
  if (!opts.sinTope && f.fecha < sumarDias(hoy, -ALQUILER_MAX_DIAS_ATRAS)) {
    return { campo: 'fecha', texto: 'Solo se pueden reportar los últimos 7 días; pide a CSD que lo registre.' };
  }
  if (opts.desdeContrato && f.fecha < opts.desdeContrato) {
    return { campo: 'fecha', texto: 'Ese día es anterior al inicio del contrato.' };
  }
  const ini = minutosDe(f.horaInicio);
  const fin = minutosDe(f.horaFin);
  if (ini === null) return { campo: 'hora_inicio', texto: 'Escribe a qué hora empezó.' };
  if (fin === null) return { campo: 'hora_fin', texto: 'Escribe a qué hora terminó.' };
  if (fin <= ini) return { campo: 'hora_fin', texto: 'La hora de fin debe ser después de la de inicio.' };
  if (f.horometroInicio === null || !(f.horometroInicio >= 0)) {
    return { campo: 'horometro_inicio', texto: 'Escribe el horómetro con que empezó.' };
  }
  if (f.horometroFin === null || !(f.horometroFin >= 0)) {
    return { campo: 'horometro_fin', texto: 'Escribe el horómetro con que terminó.' };
  }
  if (f.horometroFin < f.horometroInicio) {
    return { campo: 'horometro_fin', texto: 'El horómetro final no puede ser menor al inicial.' };
  }
  if (f.horometroFin - f.horometroInicio > ALQUILER_HORAS_EXCESO && !f.motivoExceso.trim()) {
    return { campo: 'motivo_exceso', texto: 'Más de 16 horas en un día: escribe el motivo.' };
  }
  if (f.queHizo.trim().length < 3) return { campo: 'que_hizo', texto: 'Cuenta qué hizo la máquina hoy.' };
  if (f.galones !== null && !(f.galones >= 0)) return { campo: 'galones', texto: 'Los galones no pueden ser negativos.' };
  return null;
}

/** Rol del contrato para esta persona. */
export function esOperador(c: Pick<AlquilerContratoApp, 'papel'>, gestor: boolean): boolean {
  return gestor || (c.papel ?? '').split(',').includes('operador');
}
export function esSupervisor(c: Pick<AlquilerContratoApp, 'papel'>): boolean {
  return (c.papel ?? '').split(',').includes('supervisor');
}

/** Ruta del talonario en el bucket privado `alquiler`: <contrato>/<fecha>/talonario-<uuid>.jpg */
export function rutaTalonario(contratoId: string, fecha: string, uuid: string): string {
  return `${contratoId}/${fecha}/talonario-${uuid}.jpg`;
}

/** «Falta foto»: el día se envió sin foto del talonario. */
export function faltaFoto(d: { talonario_foto_path: string | null }): boolean {
  return !d.talonario_foto_path;
}

/** Rutas que el usuario EXTERNO puede abrir (todo lo demás lo devuelve a /alquiler). Espejo de su rol: solo el módulo. */
export function rutaPermitidaExterno(url: string): boolean {
  const p = url.split(/[?#]/)[0];
  return /^\/(alquiler|auth|actualizar|403)(\/|$)/.test(p);
}

/** EM10f — el operador solo toma una foto del horómetro y elige el motivo; el sistema calcula las horas. */
export type MomentoLectura = 'inicio_dia' | 'pausa_comida' | 'pausa' | 'reanudar' | 'fin_jornada';

export const MOMENTOS_LECTURA: { id: MomentoLectura; etiqueta: string; ayuda: string }[] = [
  { id: 'inicio_dia', etiqueta: 'Inicio del día', ayuda: 'Cuando arrancas a trabajar' },
  { id: 'pausa_comida', etiqueta: 'Pausa de comida', ayuda: 'Cuando paras a comer' },
  { id: 'pausa', etiqueta: 'Pausa', ayuda: 'Otra parada (clima, espera…)' },
  { id: 'reanudar', etiqueta: 'Volví al trabajo', ayuda: 'Cuando retomas después de una pausa' },
  { id: 'fin_jornada', etiqueta: 'Fin de jornada', ayuda: 'Cuando terminas el día' },
];

/** Etiqueta (clave i18n) de un motivo guardado, incluido el de combustible. */
export function etiquetaMomento(id: string): string {
  if (id === 'combustible') return 'Combustible';
  return MOMENTOS_LECTURA.find((m) => m.id === id)?.etiqueta ?? id;
}

/** Qué sigue lógicamente según la última lectura del día (solo sugiere; la persona elige). */
export function momentoSugerido(ultimo: string | null): MomentoLectura {
  if (!ultimo || ultimo === 'combustible') return ultimo ? 'fin_jornada' : 'inicio_dia';
  if (ultimo === 'pausa_comida' || ultimo === 'pausa') return 'reanudar';
  if (ultimo === 'fin_jornada') return 'inicio_dia';
  return 'fin_jornada';
}

/** Horas del día = mayor lectura − menor lectura (lo mismo que calcula el servidor). */
export function horasDelDia(lecturas: { horometro: number }[]): number | null {
  if (lecturas.length < 2) return lecturas.length ? 0 : null;
  const v = lecturas.map((l) => l.horometro);
  return Math.round((Math.max(...v) - Math.min(...v)) * 10) / 10;
}

/** Ruta de una foto de lectura / combustible en el bucket privado `alquiler`. */
export function rutaFotoAlquiler(contratoId: string, fecha: string, tipo: 'lectura' | 'horometro' | 'conduce', uuid: string): string {
  return `${contratoId}/${fecha}/${tipo}-${uuid}.jpg`;
}

/** ¿El número leído por la IA es creíble para ofrecerlo ya llenado? (si no, se pide escribirlo). */
export function lecturaCreible(h: number | null, confianza: number | null, minimoConocido: number | null): boolean {
  if (h === null || !Number.isFinite(h) || h < 0) return false;
  if ((confianza ?? 0) < 0.5) return false;
  if (minimoConocido !== null && h < minimoConocido - 0.5) return false;
  return true;
}
