/**
 * EH4 — las acciones que prepara Compa (`proponer_*`) llegan como un enlace `/borrador/<uuid>` dentro del texto de la
 * respuesta. Devuelve el id del borrador (o null) para pintar la tarjeta «Revisar».
 */
export function borradorIdDeTexto(texto: string | null | undefined): string | null {
  const m = /\/borrador\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(texto ?? '');
  return m ? m[1] : null;
}
