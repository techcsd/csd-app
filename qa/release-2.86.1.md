# Release 2.86.1 — aviso del borrador en Salida de material
- Equipo/dispositivo: ninguno (el cable del teléfono falló el 2026-12-22). Sin prueba en teléfono.
- Versión de origen: **2.86.0** → **2.86.1** por la ruta in-app: **NO probada por Claude**; la prueba en teléfono la hará Xaviel después de publicar.
- Qué se probó: `ng test` (328), `npm run build`. Cambio solo de interfaz (banner con «Empezar de nuevo» / «Seguir con esta» cuando se restaura un borrador de salida con carrito); sin cambios de servidor.
- Resultado: sin prueba en teléfono.
- Fecha: 2026-12-22

OK: 2026-12-22 publicación a prod autorizada por Xaviel ("pues hazlo, hay que resolver todo" tras "MANDA TODO A PROD"), asumiendo él mismo la prueba en teléfono después.

## Pendiente (Xaviel, con 2.86.1 instalado en prod)
- [ ] Dejar una salida a medias, salir y volver a «Registrar salida»: aparece el aviso; «Empezar de nuevo» vacía el carrito; «Seguir con esta» lo conserva.
