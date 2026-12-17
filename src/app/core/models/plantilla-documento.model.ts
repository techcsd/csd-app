// CF7 (app) — motor de plantillas de documento portado del padre (SGC web).
export type PlantillaCategoria =
  | 'contrato'
  | 'recibo_pago'
  | 'orden_pago'
  | 'carta_entrega'
  | 'acta_incidencia'
  | 'otro'
  // EJ6 — plantillas legales 2026 (Word original con huecos)
  | 'contrato_obra'
  | 'descargo_csd'
  | 'descargo_maestro'
  | 'carta_renuncia';

export type CampoTipo = 'texto' | 'numero' | 'fecha' | 'textarea';

export interface CampoPlantilla {
  key: string;
  label: string;
  tipo: CampoTipo;
}

export interface PlantillaDocumento {
  id: string;
  nombre: string;
  categoria: PlantillaCategoria;
  contenido_html: string;
  campos: CampoPlantilla[];
  origen: 'sistema' | 'usuario';
  activo: boolean;
  es_default?: boolean;
  /** EJ6 — Word original en el bucket `plantillas-docx` y la clave de variable de cada `____` (en orden). */
  docx_path?: string | null;
  huecos?: string[] | null;
  version?: number | null;
  created_at: string;
}

/** Datos de la empresa usados por el motor de merge (variables del contrato). */
export interface EmpresaLite {
  razon_social: string | null;
  nombre_comercial: string | null;
  rnc: string | null;
  representante: string | null;
  gerente_general: string | null;
  direccion: string | null;
  ciudad: string | null;
}

// CF7 — catálogo de variables para el asistente de espacios del Word de Sonia.
// `origen`: 'empresa'|'trabajador'|'obra'|'generar' = se resuelve solo al generar;
// 'manual' = se escribe a mano. La clave ES el {{token}} que queda en la plantilla.
export interface VariableContrato {
  key: string;
  label: string;
  origen: 'empresa' | 'trabajador' | 'obra' | 'generar' | 'manual';
  /** CO12 — dato de ejemplo para "Ver"/"Probar con datos" (un solo lugar, no se repite por plantilla). */
  ejemplo?: string;
}

export const VARIABLES_CONTRATO: VariableContrato[] = [
  { key: 'empresa_razon_social', label: 'Empresa — razón social', origen: 'empresa', ejemplo: 'Scheker & Domínguez Constructora, SRL' },
  { key: 'empresa_rnc', label: 'Empresa — RNC', origen: 'empresa', ejemplo: '1-30-12345-6' },
  { key: 'empresa_domicilio', label: 'Empresa — domicilio social', origen: 'empresa', ejemplo: 'Av. Winston Churchill #123, Santo Domingo' },
  { key: 'empresa_ciudad', label: 'Empresa — ciudad', origen: 'empresa', ejemplo: 'Santo Domingo' },
  { key: 'empresa_gerente_general', label: 'Empresa — gerente general', origen: 'empresa', ejemplo: 'Xaviel Terrero' },
  { key: 'empresa_representante', label: 'Empresa — representante', origen: 'empresa', ejemplo: 'Xaviel Terrero' },
  { key: 'trabajador_nombre', label: 'Trabajador — nombre', origen: 'trabajador', ejemplo: 'Juan Pérez' },
  { key: 'trabajador_documento', label: 'Trabajador — cédula/documento', origen: 'trabajador', ejemplo: '001-1234567-8' },
  { key: 'trabajador_nacionalidad', label: 'Trabajador — nacionalidad', origen: 'trabajador', ejemplo: 'dominicano' },
  { key: 'trabajador_domicilio', label: 'Trabajador — domicilio', origen: 'trabajador', ejemplo: 'Calle Segunda #45, Los Mina' },
  { key: 'trabajador_cargo', label: 'Trabajador — cargo', origen: 'trabajador', ejemplo: 'Ingeniero de Campo' },
  { key: 'trabajador_tarifa_hora', label: 'Trabajador — salario por hora (número)', origen: 'trabajador', ejemplo: '250' },
  { key: 'trabajador_tarifa_hora_letras', label: 'Trabajador — salario por hora (en letras)', origen: 'trabajador', ejemplo: 'Doscientos cincuenta pesos' },
  // EJ6 — plantillas legales 2026 (contrato por obra, descargos, carta de renuncia)
  { key: 'trabajador_nacionalidad_doc', label: 'Trabajador — nacionalidad (concordada: haitiana, dominicana…)', origen: 'trabajador', ejemplo: 'haitiana' },
  { key: 'tarifa_hora_letras', label: 'Salario por hora (en letras, mayúsculas)', origen: 'trabajador', ejemplo: 'TRESCIENTOS CINCUENTA' },
  { key: 'maestro_nombre', label: 'Maestro / encargado de cuadrilla — nombre', origen: 'trabajador', ejemplo: 'Juan Maestro' },
  { key: 'maestro_documento', label: 'Maestro / encargado de cuadrilla — documento', origen: 'trabajador', ejemplo: '001-9999999-9' },
  { key: 'dia_num', label: 'Día (número)', origen: 'generar', ejemplo: '16' },
  { key: 'dia_letras', label: 'Día (en letras)', origen: 'generar', ejemplo: 'dieciséis' },
  { key: 'mes_nombre', label: 'Mes (nombre)', origen: 'generar', ejemplo: 'diciembre' },
  { key: 'anio_sufijo', label: 'Año (después de «dos mil»)', origen: 'generar', ejemplo: 'veintiséis' },
  { key: 'obra_periodo', label: 'Obra — período del contrato', origen: 'manual', ejemplo: 'seis (6) meses' },
  { key: 'fecha_termino', label: 'Fecha en que terminó la relación', origen: 'manual', ejemplo: '10 de diciembre de 2026' },
  { key: 'monto_letras', label: 'Monto pagado (en letras)', origen: 'manual', ejemplo: 'VEINTE MIL PESOS' },
  { key: 'monto_rd', label: 'Monto pagado (RD$)', origen: 'manual', ejemplo: '20,000.00' },
  { key: 'monto_centavos', label: 'Centavos', origen: 'manual', ejemplo: '00' },
  { key: 'concepto_pago', label: 'Concepto del pago', origen: 'manual', ejemplo: 'prestaciones laborales' },
  { key: 'cuenta_numero', label: 'Cuenta bancaria — número', origen: 'manual', ejemplo: '000123456' },
  { key: 'testigos_ciudad', label: 'Testigos — ciudad donde residen', origen: 'manual', ejemplo: 'Santo Domingo' },
  { key: 'testigo_3_nombre', label: 'Testigo 3 — nombre', origen: 'manual', ejemplo: 'Luis Peña' },
  { key: 'botas_cantidad_letras', label: 'EPP — botas (en letras)', origen: 'manual', ejemplo: 'dos' },
  { key: 'chaleco_cantidad_letras', label: 'EPP — chaleco (en letras)', origen: 'manual', ejemplo: 'uno' },
  { key: 'casco_cantidad_letras', label: 'EPP — casco (en letras)', origen: 'manual', ejemplo: 'uno' },
  { key: 'arnes_cantidad_letras', label: 'EPP — arnés (en letras)', origen: 'manual', ejemplo: 'uno' },
  { key: 'cuenta_banco', label: 'Cuenta bancaria — banco', origen: 'manual', ejemplo: 'Banco Popular' },
  { key: 'notario_nombre', label: 'Notario — nombre', origen: 'manual', ejemplo: 'Lic. Ana Gómez' },
  { key: 'notario_ciudad', label: 'Notario — del número de (ciudad)', origen: 'manual', ejemplo: 'Distrito Nacional' },
  { key: 'notario_matricula', label: 'Notario — matrícula', origen: 'manual', ejemplo: '12345' },
  { key: 'obra_cliente', label: 'Obra — cliente', origen: 'obra', ejemplo: 'Grupo Rosch' },
  { key: 'obra_nombre', label: 'Obra — nombre', origen: 'obra', ejemplo: 'Torre Alpha' },
  { key: 'fecha_letras', label: 'Fecha de hoy (en letras)', origen: 'generar', ejemplo: '14 de octubre de 2026' },
  { key: 'ciudad', label: 'Ciudad de la firma', origen: 'generar', ejemplo: 'Santo Domingo' },
  { key: 'botas_cantidad', label: 'EPP — botas (cantidad)', origen: 'manual', ejemplo: '2' },
  { key: 'chaleco_cantidad', label: 'EPP — chaleco (cantidad)', origen: 'manual', ejemplo: '1' },
  { key: 'casco_cantidad', label: 'EPP — casco (cantidad)', origen: 'manual', ejemplo: '1' },
  { key: 'arnes_cantidad', label: 'EPP — arnés (cantidad)', origen: 'manual', ejemplo: '1' },
  { key: 'testigo_1_nombre', label: 'Testigo 1 — nombre', origen: 'manual', ejemplo: 'María Santos' },
  { key: 'testigo_1_cedula', label: 'Testigo 1 — cédula', origen: 'manual', ejemplo: '001-9876543-2' },
  { key: 'testigo_2_nombre', label: 'Testigo 2 — nombre', origen: 'manual', ejemplo: 'Pedro Ramírez' },
  { key: 'testigo_2_cedula', label: 'Testigo 2 — cédula', origen: 'manual', ejemplo: '001-5554443-1' },
];
