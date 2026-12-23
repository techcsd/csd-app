# Release 2.87.5 — Chat: borrar, reenviar, doble check, filtro Obras, presencia (hotfix)
- Equipo/dispositivo: ninguno (cable USB roto). Sin prueba en teléfono.
- Versión de origen: **2.87.4** → **2.87.5** por la ruta in-app: NO probada por Claude.
OK: 2026-12-23 publicación a prod autorizada por Xaviel ("do all of these now and send them as a hotfix"; "send all to prod").
- Qué se probó: `ng test` 431/431, `npm run build`; servidor (SGC EM7b) en dev y prod con test PASS según sgc-d9.
- Resultado: sin prueba en teléfono.

## Casillas
- [ ] Borrar mensaje propio: burbuja «Mensaje eliminado» en ambos lados y en la bandeja.
- [ ] Reenviar a otra conversación; etiqueta «Reenviado».
- [ ] Doble check en la lista solo si el último mensaje es mío.
- [ ] Filtro Obras y asignar/quitar obra desde el hilo.
- [ ] En línea / escribiendo… en el encabezado.
- [ ] Actualización in-app 2.87.4 → 2.87.5.
