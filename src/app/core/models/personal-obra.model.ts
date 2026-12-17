// AR1 — Registro de Personal de obra (app). Espeja el modelo de SGC (misma
// entidad/contrato) para que el carnet/QR y el expediente coincidan con la web.

export type Nacionalidad = 'dominicano' | 'haitiano' | 'otro';
// AV4 — catálogo de tipo de documento homologado con la web (SGC): se agrega
// `id_permiso_trabajo` (ID / permiso de trabajo, para haitianos regularizados).
export type TipoDocumento = 'cedula' | 'id_permiso_trabajo' | 'pasaporte' | 'carnet_electoral' | 'ninguno';
export type EstadoPersonal = 'activo' | 'inactivo';
// AV4 — eje TECNICO del listado (cuadrilla), independiente del cargo (nivel).
export type Cuadrilla = 'varillero' | 'carpintero' | 'ayudante' | 'capataz' | 'otro';
// AV4 — estado de aseguramiento (flag manual, default aprobado por RRHH).
export type AseguramientoEstado = 'asegurado' | 'no_asegurado' | 'desconocido';

/** Los 5 tipos de foto de evidencia (en el orden del expediente). */
export type FotoTipo = 'persona' | 'documento' | 'pared' | 'carnet' | 'persona_carnet_cedula';

export interface Cargo {
  id: string;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  categoria?: string | null;
  activo: boolean;
  orden: number;
}

export interface PersonalFoto {
  id: string;
  personal_id: string;
  tipo: FotoTipo;
  foto_path: string;
  created_at: string;
}

export interface PersonalFirma {
  id: string;
  personal_id: string;
  plantilla_id?: string | null;
  documento_nombre: string;
  firma_path: string;
  documento_path?: string | null;
  documento_html?: string | null; // CF7 — snapshot del contrato generado con la plantilla
  metodo: 'pad' | 'foto';
  firmado_at: string;
}

// CF1 — líneas de firma por rol de un documento (empleador/testigos además del trabajador).
export type FirmaRol = 'trabajador' | 'empleador' | 'testigo_1' | 'testigo_2';
export type FirmaLineaEstado = 'pendiente' | 'firmado' | 'papel';

export interface FirmaLinea {
  id: string;
  firma_id: string;
  rol: FirmaRol;
  estado: FirmaLineaEstado;
  metodo: 'pad' | 'foto' | 'fisico' | null;
  firma_path: string | null;
  firmante_nombre: string | null;
  firmante_cedula: string | null;
  firmado_at: string | null;
}

export const FIRMA_ROL_LABEL: Record<FirmaRol, string> = {
  trabajador: 'El trabajador',
  empleador: 'El empleador',
  testigo_1: 'Testigo 1',
  testigo_2: 'Testigo 2',
};

export interface PersonalObra {
  id: string;
  proyecto_id: string;
  nombre: string;
  apellido?: string | null;
  nacionalidad: Nacionalidad;
  tipo_documento: TipoDocumento;
  documento_numero?: string | null;
  cargo_id?: string | null;
  // AV4 — cuadrilla (eje TECNICO) + aseguramiento + activo en obra (ciclo de import).
  cuadrilla?: Cuadrilla | string | null;
  aseguramiento_estado?: AseguramientoEstado;
  aseguramiento_fecha?: string | null;
  activo_en_obra?: boolean;
  empleado_id?: string | null;
  telefono?: string | null;
  notas?: string | null;
  /** EJ6 — datos de ficha que llenan los documentos legales y la póliza. */
  domicilio?: string | null;
  tarifa_hora?: number | null;
  fecha_nacimiento?: string | null;
  maestro_id?: string | null;
  carnet_numero?: string | null;
  carnet_emitido_at?: string | null;
  carnet_emitido_por?: string | null;
  estado: EstadoPersonal;
  // CE1/CP1 — "¿le falta algo?" (expediente): devueltas por `listar_personal_obra`
  // vía EXISTS contra firmas/fotos — no son columnas propias de la tabla.
  tiene_contrato?: boolean;
  tiene_foto_persona?: boolean;
  es_prueba?: boolean;
  registrado_por?: string | null;
  /** CE2 — nombre de quien registró, resuelto por el RPC definer `listar_personal_obra`
   *  (el embed a `usuarios` bajo RLS volvía null para roles sin lectura de usuarios). */
  registrado_por_nombre?: string | null;
  created_at: string;
  updated_at: string;
  // joins
  cargo?: Cargo | null;
  proyecto?: { nombre: string; codigo?: string | null } | null;
}

export interface PersonalConteos {
  total: number;
  por_cargo: { cargo: string; codigo: string | null; total: number }[];
  por_nacionalidad: { nacionalidad: string; total: number }[];
}

export const NACIONALIDADES: { value: Nacionalidad; label: string; icon: string }[] = [
  { value: 'dominicano', label: 'Dominicano', icon: '🇩🇴' },
  { value: 'haitiano', label: 'Haitiano', icon: '🇭🇹' },
  { value: 'otro', label: 'Otra', icon: '🌎' },
];

export const TIPOS_DOCUMENTO: { value: TipoDocumento; label: string; icon: string }[] = [
  { value: 'cedula', label: 'Cédula', icon: '🪪' },
  { value: 'id_permiso_trabajo', label: 'ID / permiso de trabajo', icon: '🆔' },
  { value: 'pasaporte', label: 'Pasaporte', icon: '📘' },
  { value: 'carnet_electoral', label: 'Carnet electoral', icon: '🗳️' },
  { value: 'ninguno', label: 'Sin documento', icon: '🚫' },
];

// AV4 — cuadrillas (eje TECNICO). "otro" = fuera de las estándar.
export const CUADRILLAS: { value: Cuadrilla; label: string }[] = [
  { value: 'varillero', label: 'Varillero (acero)' },
  { value: 'carpintero', label: 'Carpintero' },
  { value: 'ayudante', label: 'Ayudante' },
  { value: 'capataz', label: 'Capataz' },
  { value: 'otro', label: 'Otra' },
];

// AV4 — estado de aseguramiento (semáforo de la ficha/control por obra).
export const ASEGURAMIENTO: { value: AseguramientoEstado; label: string; icon: string }[] = [
  { value: 'asegurado', label: 'Asegurado', icon: '🟢' },
  { value: 'no_asegurado', label: 'No asegurado', icon: '🔴' },
  { value: 'desconocido', label: 'Sin definir', icon: '⚪' },
];
export const ASEGURAMIENTO_LABEL: Record<string, string> = {
  asegurado: 'Asegurado',
  no_asegurado: 'No asegurado',
  desconocido: 'Sin definir',
};

/** Guía de las 5 fotos del expediente (orden + instrucción en pantalla). */
export const FOTOS_GUIA: { tipo: FotoTipo; label: string; ayuda: string; hint: string }[] = [
  { tipo: 'persona', label: 'Foto de la persona', ayuda: 'Rostro visible, de frente.', hint: '🧍' },
  { tipo: 'documento', label: 'Foto del documento', ayuda: 'Cédula o pasaporte, legible.', hint: '🪪' },
  { tipo: 'pared', label: 'Foto pegado a la pared', ayuda: 'Cuerpo de frente contra la pared (tipo ficha).', hint: '🧱' },
  { tipo: 'carnet', label: 'Foto del carnet', ayuda: 'El carnet entregado, legible.', hint: '🎫' },
  { tipo: 'persona_carnet_cedula', label: 'Persona con carnet y cédula', ayuda: 'Sosteniendo el carnet y la cédula, rostro visible.', hint: '🤳' },
];

export const NACIONALIDAD_LABEL: Record<string, string> = {
  dominicano: 'Dominicano',
  haitiano: 'Haitiano',
  otro: 'Otra',
};

export const ESTADO_LABEL: Record<string, string> = {
  activo: 'Activo',
  inactivo: 'Inactivo',
};

// ED4 — veto de personal de obra (consumo; vetar/levantar se hace en la web).
/** Resultado de `personal_obra_veto_consultar`. */
export interface VetoConsulta {
  vetado: boolean;
  veto: {
    id: string;
    nombre: string;
    categoria: string | null;
    motivo: string | null;
    vetado_por: string | null;
    vetado_por_nombre: string | null;
    vetado_at: string | null;
  } | null;
  posible_coincidencia: { veto_id: string; nombre: string; categoria: string | null; tiene_documento: boolean }[];
  /** EI5 — qué dato coincidió con la persona vetada (documento, nombre, teléfono…). Servidor 170+. */
  coincide_por?: string[];
  /** EI5 — el servidor decide si la coincidencia BLOQUEA el registro. Ausente = servidor viejo. */
  bloquea?: boolean;
}

/** EI5 — ¿esta consulta bloquea el registro? Servidor nuevo manda `bloquea`; el viejo, solo `vetado`. */
export function vetoBloquea(v: VetoConsulta | null | undefined): boolean {
  if (!v) return false;
  return v.bloquea ?? v.vetado;
}

const COINCIDE_LABEL: Record<string, string> = {
  documento: 'documento',
  nombre: 'nombre',
  apellido: 'apellido',
  nombre_completo: 'nombre',
  telefono: 'teléfono',
  carnet: 'carnet',
};

/** EI5 — "documento, nombre" a partir de `coincide_por` (vacío si el servidor no lo manda). */
export function coincideTexto(v: VetoConsulta | null | undefined): string {
  const arr = v?.coincide_por ?? [];
  return arr.map((c) => COINCIDE_LABEL[c] ?? c).join(', ');
}

/** Fila de `personal_obra_vetados_en_obra`. */
export interface VetadoEnObra {
  personal_id: string;
  proyecto_id: string;
  proyecto_nombre: string | null;
  nombre: string;
  documento: string | null;
  veto_id: string;
  categoria: string | null;
  motivo: string | null;
  vetado_por_nombre: string | null;
  vetado_at: string | null;
  activo_en_obra: boolean;
}

/** ED4 — "robo_hurto" → "Robo hurto" (la categoría llega como código del servidor). */
export function etiquetaCategoriaVeto(c: string | null | undefined): string {
  const s = String(c ?? '').replace(/_/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

/** EJ6 — documento legal del expediente (contrato por obra, descargos, renuncia). */
export type PersonalDocCategoria = 'contrato_obra' | 'descargo_csd' | 'descargo_maestro' | 'carta_renuncia';
export type PersonalDocEstado = 'generado' | 'por_firmar' | 'firmado' | 'anulado';

export interface PersonalDocumento {
  id: string;
  personal_id: string;
  plantilla_id: string | null;
  plantilla_version: number | null;
  categoria: PersonalDocCategoria | 'otro';
  estado: PersonalDocEstado;
  valores: Record<string, string>;
  docx_path: string | null;
  pdf_path: string | null;
  firmado_path: string | null;
  generado_at: string;
  firmado_at: string | null;
}

export const PERSONAL_DOC_LABEL: Record<PersonalDocCategoria, string> = {
  contrato_obra: 'Contrato por obra o servicio',
  descargo_csd: 'Recibo de descargo (empresa)',
  descargo_maestro: 'Recibo de descargo (maestro)',
  carta_renuncia: 'Carta de renuncia',
};
export const PERSONAL_DOC_ESTADO_LABEL: Record<PersonalDocEstado | 'no_generado', string> = {
  no_generado: 'No generado', generado: 'Generado', por_firmar: 'Por firmar', firmado: 'Firmado', anulado: 'Anulado',
};

/** EJ6 — solicitud de aseguramiento (bandeja de RRHH). */
export type AseguramientoSolicitudEstado = 'por_asegurar' | 'faltan_datos' | 'enviado' | 'asegurado' | 'rechazado' | 'baja_pendiente' | 'dado_de_baja';
export interface AseguramientoFila {
  id: string; tipo: 'alta' | 'baja'; estado: AseguramientoSolicitudEstado; created_at: string; updated_at: string; personal_id: string;
  nombre: string; documento: string | null; tipo_documento: string | null; cargo: string | null; obra: string | null;
  fecha_nacimiento: string | null; tarifa_hora: number | null;
  cedula_path: string | null; contrato_firmado_path: string | null; contrato_firmado_at: string | null;
  poliza_numero: string | null; aseguradora: string | null; vence: string | null; pdf_path: string | null;
  falta_texto: string | null; notas: string | null; pedido_por_nombre: string | null;
}
export const ASEGURAMIENTO_ESTADO_LABEL: Record<AseguramientoSolicitudEstado, string> = {
  por_asegurar: 'Por asegurar', faltan_datos: 'Faltan datos', enviado: 'Enviado a la aseguradora', asegurado: 'Asegurado',
  rechazado: 'Rechazado', baja_pendiente: 'Baja pendiente', dado_de_baja: 'Dado de baja',
};
