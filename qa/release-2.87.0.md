# Release 2.87.0 — Ronda EM (21-dic): Alquiler, CSD Chat renovado, Mi agente, tickets
- Equipo/dispositivo: ninguno (cable USB roto). **Nada de esta ronda se probó en teléfono**; todo lo de abajo lo prueba Xaviel.
- Versión de origen: **2.86.2** → **2.87.0** por la ruta in-app: NO probada por Claude.
OK: 2026-12-22 publicación a prod autorizada por Xaviel ("i need this change on the prod now"), asumiendo él mismo la prueba en teléfono después.
- Qué se probó: `ng test` (409), `npm run build` con todos los guardianes (tokens, tropos, i18n, bundle inicial 1,46 MB < 1,5 MB). Layout del hotfix del chat reproducido en Edge headless.
- Resultado: sin prueba en teléfono.

## Casillas (todas abiertas, las marca Xaviel)
**CSD Chat (iPhone PWA y Android APK)** — el hotfix 2.86.2 ya está en dev.
- [ ] Abre y muestra los chats (lista con búsqueda, filtros Todos/No leídos/Grupos, «Mi agente» fijado, botón «Nuevo chat»).
- [ ] Hilo: burbujas, hora y check dentro, enviar/micrófono, toque largo → Responder / Copiar.
- [ ] Sin PIN por defecto; Ajustes › Seguridad › «Pedir PIN al abrir» lo crea/quita; quien ya tenía PIN lo conserva.
- [ ] Teclado abierto: la caja de escribir no se tapa (iOS).
**Alquiler**
- [ ] Usuario externo (edge `alquiler-crear-externo`): solo ve Alquiler, sin PIN, sin pedir ubicación; `/home` a mano lo devuelve.
- [ ] Reporte del día: con foto, sin foto («Falta foto»), en modo avión (sale al volver), >16 h pide motivo, hace 8 días se rechaza.
- [ ] Aprobar/devolver en SGC web: «Devuelto + nota» se ve; «Corregir» deja versión nueva.
- [ ] Supervisor: «Confirmo lo reportado». Chofer operador sin módulo ve la tarjeta.
**Mi agente / calendario / avisos**
- [ ] «Ir al pendiente» abre la pantalla correcta; entregas repetidas = una fila; Lista · Oficina.
- [ ] Calendario: título primero, evento corto en una línea, «Vence 4:00 p. m.», toque largo.
- [ ] Tocar una notificación abre el elemento exacto; borrado → «Ese elemento ya no está».
**Tickets / conduces**
- [ ] Código RP-xxxxx visible y copiable; reporte por voz con fallo de IA → «Resumen pendiente».
- [ ] Aceptar transferencia sin vehículo: selector, «Aceptaciones sin enviar», reintento; «Transporta» cambia.
- [ ] Filtrar conduces por estado (recuerda la elección); «Cerrar como entregados en su momento» (inventario).
- [ ] Informe del agente como tarjeta; informe viejo con tabla convertido.
**Movimiento**
- [ ] Hojas, diálogos, avisos entran/salen; con «Reducir movimiento» solo fundido. Probar en Xiaomi gama baja.
**General**
- [ ] Actualización in-app 2.86.2 → 2.87.0; ambos APK descargables desde dev.
