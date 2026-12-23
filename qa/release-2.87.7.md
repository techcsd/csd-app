# Release 2.87.7 — CSD Chat: la actualización in-app no abría (hotfix de 2.87.6)
- Equipo/dispositivo: Xiaomi M2101K6G (adb 6dbf1af4), CSD Chat prod 2.87.5, usuario QA `qa_logistica`. Probado por Claude con adb el 2026-12-23.
- Versión de origen: **2.87.5** → **2.87.7**. OJO: la 2.87.5 y 2.87.6 de CSD Chat NO pueden actualizarse desde el banner (es el fallo que corrige esta versión); la primera vez hay que instalar el APK a mano (enlace `csd-chat-latest.apk`). Desde 2.87.7 en adelante la ruta in-app sí existe.
OK: 2026-12-23 publicación a prod autorizada por Xaviel ("build the chat features and send them to prod, dont let nothing pending"; "a phone is connected u can test it and work with it").
- Fallo hallado en el teléfono: al tocar el banner «Nueva versión 2.87.6 disponible — toca para actualizar» no pasaba nada. Causa: `routesChat` (app.routes.chat.ts) no tenía la ruta `/actualizar` y el comodín `**` redirigía a Chats; tampoco funcionaba la push de «versión publicada». Afecta a CSD Chat desde 2.84.0.
- Corrección: ruta `actualizar` (authGuard) en `routesChat`, antes del comodín + prueba en `producto.spec.ts`.
- No probado todavía: la pantalla /actualizar y la instalación in-app en CSD Chat (se prueba con 2.87.7 → siguiente versión).
- Resultado: pendiente de que Xaviel lo repita en su teléfono.

## Casillas
- [ ] CSD Chat 2.87.7: tocar el banner abre la pantalla «Actualizar» (no vuelve a Chats).
- [ ] Instalar la siguiente versión desde ese banner sin pasar por adb.
- [ ] «Mi agente»: sin ✓ en la lista, sin «Eliminar», título «Mi agente» (de 2.87.6).
