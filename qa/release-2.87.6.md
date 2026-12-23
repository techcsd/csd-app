# Release 2.87.6 — Chat: «Mi agente» sin check ni borrado (hotfix de 2.87.5)
- Equipo/dispositivo: Xiaomi M2101K6G (adb 6dbf1af4), CSD Chat prod 2.87.5, usuario QA `qa_logistica`. Probado por Claude con adb el 2026-12-23.
- Versión de origen: **2.87.5** → **2.87.6** (la 2.84.3 → 2.87.5 se instaló encima con `adb install -r` sin error de firma; la ruta in-app 2.87.5 → 2.87.6 NO la probó Claude).
OK: 2026-12-23 publicación a prod autorizada por Xaviel ("build the chat features and send them to prod, dont let nothing pending"; "a phone is connected u can test it and work with it").
- Qué se probó en el teléfono (2.87.5, prod real): borrar mensaje propio (confirmación «¿Eliminar este mensaje para todos?» → «Mensaje eliminado»; `deleted_at` puesto en prod y persiste al reabrir); reenviar a otra conversación (queda `reenviado_de` en prod; el selector excluye «Mi agente»); asignar obra desde el hilo → chip «Obras» + etiqueta de la obra en la fila + sub-filtro; quitar obra.
- Fallo hallado y corregido aquí: «Mi agente» guarda sus mensajes con `autor_id` = el usuario (`remitente_agente=true`) y la lista le pintaba el ✓ de «enviado» y el hilo permitía borrar los mensajes del agente; el título del hilo decía «Conversación». Corregido: sin check, sin borrar, título «Mi agente».
- No probado: doble check «entregado/leído» y presencia «En línea» (requieren un segundo dispositivo con otro usuario conectado); actualización in-app 2.87.5 → 2.87.6.
- Resultado: pendiente de que Xaviel repita en su teléfono con la 2.87.6.

## Casillas
- [x] Borrar mensaje propio (probado en 2.87.5).
- [x] Reenviar a otra conversación (probado en 2.87.5).
- [x] Filtro Obras y asignar/quitar obra (probado en 2.87.5).
- [ ] «Mi agente»: sin ✓ en la lista, sin «Eliminar» en el menú, título «Mi agente».
- [ ] Doble check azul cuando la otra persona lo lee.
- [ ] En línea / escribiendo… en el encabezado con dos teléfonos.
- [ ] Actualización in-app 2.87.5 → 2.87.6.
