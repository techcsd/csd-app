// EM17 / EM11.6 — UN solo mapa «ruta web de SGC → ruta de la app» para abrir el elemento EXACTO de una notificación
// (push o bandeja) y para «Ir al pendiente» de Mi agente. Función pura: se prueba sin red ni router.
//
// Contrato del servidor (SGC em11/em17): la `ruta` viaja como ruta WEB con id/filtros en el query o en el camino
// (`/admin/reportes?id=<uuid>`, `/admin/reportes?estado=abierto&mas_de=48h`, `/inventario/pendientes-cierre`,
// `/inventario/requisiciones`, `/flota/combustible`). Lo que la app no tenga se abre en la web con aviso.

export interface RutaPendiente {
  /** Ruta de la app (con id/query si lo hay), o null si la app no tiene esa pantalla. */
  ruta: string | null;
  /** true = la app no tiene esa pantalla: abrir el detalle en la web con aviso. */
  soloWeb: boolean;
  /** Si la ruta lleva un elemento concreto: qué tabla/id verificar antes de abrir («Ese elemento ya no está»). */
  elemento?: { tipo: 'reporte' | 'conduce' | 'echada' | 'requisicion'; id: string };
}

const UUID = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;

/** Parte «/ruta?query» en camino y parámetros (sin depender de URL absoluta). */
function partir(r: string): { camino: string; query: URLSearchParams } {
  const i = r.indexOf('?');
  const camino = (i === -1 ? r : r.slice(0, i)).replace(/\/+$/, '') || '/';
  return { camino, query: new URLSearchParams(i === -1 ? '' : r.slice(i + 1)) };
}

/**
 * Traduce una ruta web de SGC a la de la app. `null`/vacía → sin destino (`ruta: null, soloWeb: false`).
 * Ruta desconocida → `soloWeb: true` (la app no la tiene).
 */
export function rutaPendienteDeWeb(rutaWeb: string | null | undefined): RutaPendiente {
  const r = (rutaWeb ?? '').trim();
  if (!r) return { ruta: null, soloWeb: false };
  const { camino, query } = partir(r);

  // Soporte: la bandeja de admin (reporte exacto o filtro «sin responder > 48 h»).
  if (camino === '/admin/reportes') {
    const id = query.get('id');
    const resto = new URLSearchParams();
    for (const k of ['estado', 'mas_de']) if (query.get(k)) resto.set(k, query.get(k) as string);
    if (id) {
      resto.set('id', id);
      return { ruta: `/admin/reportes?${resto.toString()}`, soloWeb: false, ...(UUID.test(id) ? { elemento: { tipo: 'reporte' as const, id } } : {}) };
    }
    const q = resto.toString();
    return { ruta: q ? `/admin/reportes?${q}` : '/admin/reportes', soloWeb: false };
  }
  // Mi reporte propio (la persona que reportó).
  if (camino === '/soporte') return { ruta: '/reportar/mis', soloWeb: false };

  // Conduces por cerrar (web: Inventario › Pendientes de cierre).
  if (camino === '/inventario/pendientes-cierre') return { ruta: '/transporte/conduces-por-cerrar', soloWeb: false };

  // Un conduce concreto.
  const conduce = camino.match(/^\/(?:inventario|flota)\/conduces?\/([0-9a-fA-F-]{36})$/);
  if (conduce) return { ruta: `/transporte/conduce-detalle/${conduce[1]}`, soloWeb: false, elemento: { tipo: 'conduce', id: conduce[1] } };
  if (camino === '/inventario/conduces') return { ruta: '/transporte/conduces-historial', soloWeb: false };

  // Requisiciones (con o sin id).
  if (camino.startsWith('/inventario/requisiciones') || camino.startsWith('/bitacora/solicitudes') || camino.startsWith('/requisiciones')) {
    const id = camino.match(UUID)?.[0] ?? query.get('id');
    return id && UUID.test(id)
      ? { ruta: `/solicitudes/requisicion/${id}`, soloWeb: false, elemento: { tipo: 'requisicion', id } }
      : { ruta: '/solicitudes/bandeja', soloWeb: false };
  }

  // Combustible: una echada concreta o el registro.
  const echada = query.get('echada') ?? camino.match(/^\/flota\/combustible\/([0-9a-fA-F-]{36})$/)?.[1] ?? null;
  if (echada && UUID.test(echada)) return { ruta: `/transporte/echada/${echada}`, soloWeb: false, elemento: { tipo: 'echada', id: echada } };
  if (camino === '/flota/combustible') return { ruta: '/transporte/combustible-log', soloWeb: false };
  if (camino === '/flota/reporte-semanal') return { ruta: '/transporte/reporte-semanal', soloWeb: false };
  if (camino === '/flota/rutas') return { ruta: '/transporte/mis-rutas', soloWeb: false };

  // Pantallas que ya tienen el mismo camino en la app.
  if (/^\/(transporte|solicitudes|mensajes|reuniones|borrador|notas|tareas|tecnologia|proyectos|bitacora|ingenieria|mi-agente|calendario)(\/|$)/.test(camino)) {
    return { ruta: r, soloWeb: false };
  }

  return { ruta: null, soloWeb: true };
}

/** Tabla donde vive cada tipo de elemento (para verificar que SIGUE existiendo antes de abrirlo). */
export const TABLA_DE_ELEMENTO: Record<NonNullable<RutaPendiente['elemento']>['tipo'], string> = {
  reporte: 'reportes_usuario',
  conduce: 'salidas_inventario',
  echada: 'registros_combustible',
  requisicion: 'solicitudes_material',
};

export const AVISO_ELEMENTO_YA_NO_ESTA = 'Ese elemento ya no está';

/** Dada una ruta YA traducida a la app, el elemento concreto que abre (si lo hay), para verificar que sigue existiendo. */
export function elementoDeRutaApp(rutaApp: string | null | undefined): RutaPendiente['elemento'] | null {
  const r = (rutaApp ?? '').trim();
  if (!r) return null;
  const { camino, query } = partir(r);
  const id36 = (s: string | undefined | null): string | null => (s && UUID.test(s) && s.length === 36 ? s : null);
  let m = camino.match(/^\/transporte\/conduce-detalle\/([^/]+)$/);
  if (m && id36(m[1])) return { tipo: 'conduce', id: m[1] };
  m = camino.match(/^\/transporte\/echada\/([^/]+)$/);
  if (m && id36(m[1])) return { tipo: 'echada', id: m[1] };
  m = camino.match(/^\/solicitudes\/requisicion\/([^/]+)$/);
  if (m && id36(m[1])) return { tipo: 'requisicion', id: m[1] };
  if (camino === '/admin/reportes' && id36(query.get('id'))) return { tipo: 'reporte', id: query.get('id') as string };
  return null;
}
