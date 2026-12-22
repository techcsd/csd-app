/**
 * EC5 — animación de cabecera en la app. MISMOS ids que la web (docs/ANIMACIONES-CABECERA.md del SGC,
 * `src/shared/motion/cabecera-animada.ts`); aquí el mapa va por el PRIMER segmento de las rutas de la app.
 * UN solo archivo: una ruta de primer nivel nueva que no aparezca aquí (ni en SIN_ANIMACION) rompe
 * `cabecera-animada.spec.ts`, así ningún módulo queda sin variante por olvido.
 */
export const VARIANTES_CABECERA = [
  'grua', 'flota', 'inventario', 'compras', 'bitacora', 'gerencia', 'rrhh', 'proyectos', 'documentos', 'legal', 'ingenieria',
  'tareas', 'reuniones', 'tecnologia', 'developer', 'sistema', 'compa', 'mensajes',
] as const;

export type VarianteCabecera = (typeof VARIANTES_CABECERA)[number];

/** px: 72/40/32 = contrato con la web; 48 = Dashboard (Inicio) de la app, para no robar espacio en móvil. */
export type TamanoCabecera = 72 | 48 | 40 | 32;
/** Pantallas internas de la app: 32 px (nota de PROMPT-161 F4). */
export const TAMANO_INTERNO: TamanoCabecera = 32;
export const TAMANO_INICIO: TamanoCabecera = 48;

export const VARIANTE_POR_SEGMENTO: Record<string, VarianteCabecera> = {
  // Sin módulo propio → la grúa del Dashboard
  perfil: 'grua', soporte: 'grua', reportar: 'grua', demo: 'grua', practica: 'grua', buscador: 'grua', borrador: 'grua',
  d: 'grua', 'conduce-qr': 'grua', 'en-proceso': 'grua', pendientes: 'grua', avisos: 'grua',
  // Módulos
  alquiler: 'flota', // EM10 — Alquiler de maquinaria: familia Flota (máquina)
  transporte: 'flota', 'resumen-dia': 'flota', incentivos: 'flota', 'mi-rendimiento': 'flota', solicitudes: 'flota',
  inventario: 'inventario', compras: 'compras', 'compras-proyecto': 'compras', bitacora: 'bitacora',
  rrhh: 'rrhh', proyectos: 'proyectos', obra: 'proyectos', documentos: 'documentos', legal: 'legal',
  ingenieria: 'ingenieria', tareas: 'tareas', notas: 'tareas', reuniones: 'reuniones',
  tecnologia: 'tecnologia', 'tecnologia-inventario': 'tecnologia', admin: 'sistema',
  mensajes: 'mensajes', compa: 'compa', claude: 'compa',
  // EK — Mi agente (agente personal: familia Compa) y Calendario (familia Reuniones).
  'mi-agente': 'compa', calendario: 'reuniones',
};

/** Pantallas que NO llevan animación (acceso, bloqueos, home que ya trae la suya). */
export const SIN_ANIMACION = new Set(['', 'home', 'auth', '403', 'actualizar', 'instalar-chat']);

/** Pantallas de Tecnología que son de desarrollo (Developer: cursor que parpadea). */
const RX_DEVELOPER = /^\/tecnologia\/(dev-notes|qa|issues|jira)(\/|$)/;

const segmento = (url: string): string => url.split(/[?#]/)[0].split('/').filter(Boolean)[0] ?? '';

export function varianteParaRuta(url: string): VarianteCabecera {
  if (RX_DEVELOPER.test(url.split(/[?#]/)[0])) return 'developer';
  return VARIANTE_POR_SEGMENTO[segmento(url)] ?? 'grua';
}

/** ¿La ruta lleva animación junto al título? (no en acceso/bloqueos/home). */
export function llevaAnimacion(url: string): boolean {
  return !SIN_ANIMACION.has(segmento(url));
}

/** ¿El primer segmento está resuelto de forma explícita (mapeado o excluido)? Lo usa la prueba. */
export function tieneVarianteExplicita(url: string): boolean {
  const s = segmento(url);
  return s in VARIANTE_POR_SEGMENTO || SIN_ANIMACION.has(s);
}
