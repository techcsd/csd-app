/** EM10 — Alquiler de maquinaria. Forma de `sgc.alquiler_mis_contratos()` (sin tarifa) y del reporte diario. */
export type AlquilerEstadoDia = 'por_revisar' | 'aprobado' | 'devuelto';
export type AlquilerPapel = 'operador' | 'supervisor';

/** Fila resumida de `alquiler_mis_contratos().reportes` (últimos 14 días). */
export interface AlquilerDiaResumen {
  id: string;
  fecha: string; // YYYY-MM-DD
  estado: AlquilerEstadoDia;
  horas: number | null;
  nota_revision: string | null;
  talonario_foto_path: string | null;
}

/** Reporte completo (lectura `alquiler_mis_reportes`, si el servidor la tiene) para corregir el día. */
export interface AlquilerDia extends AlquilerDiaResumen {
  hora_inicio?: string | null; // HH:MM[:SS]
  hora_fin?: string | null;
  almuerzo_min?: number | null;
  horometro_inicio?: number | null;
  horometro_fin?: number | null;
  que_hizo?: string | null;
  talonario_numero?: string | null;
  galones?: number | null;
  motivo_exceso?: string | null;
  confirmado_en?: string | null;
}

export interface AlquilerContratoApp {
  id: string;
  codigo: string;
  estado: string;
  desde: string;
  hasta: string | null;
  obra_cliente: string | null;
  cliente: string;
  horometro_entrega: number;
  maquina: { id: string; placa: string | null; tipo: string };
  /** 'operador', 'supervisor' o 'operador,supervisor'; null si ve el contrato como gestor. */
  papel: string | null;
  ultimo_horometro: number | null;
  reportes: AlquilerDiaResumen[];
}

/** Lo que la persona llena en el formulario del día. */
export interface AlquilerReporteForm {
  contratoId: string;
  fecha: string;
  horaInicio: string; // HH:MM
  horaFin: string;
  almuerzoMin: number;
  horometroInicio: number | null;
  horometroFin: number | null;
  queHizo: string;
  talonarioNumero: string;
  galones: number | null;
  motivoExceso: string;
}
