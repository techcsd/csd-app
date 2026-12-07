# Release 2.79.0
- Equipo/dispositivo: **Samsung Android 10 (R58M95G8L3J, 720x1560)**, APK dev 2.79.0 instalada con `adb install -r`, usuario QA `QA flota elevado` (dev, es_prueba).
- Versión de origen: **PENDIENTE** — la actualización in-app desde 2.78.2 NO se probó (instalación por adb).
- Qué se probó (dev): (1) «Compartir PDF» en el detalle de REQ-009034 abre la hoja de compartir de Android con `requisicion-REQ-009034-b65512.pdf` (contenido del PDF no inspeccionado visualmente); (2) Aprobar: casilla «Enviar a compra lo que no alcance en el almacén» desmarcada por defecto; renglón no catalogado + «Del almacén» muestra «Mapea el renglón al catálogo o márcalo como Comprar» y bloquea; al marcarlo «Comprar» la casilla pasa a marcada; con Torre Alpha el resumen dice «Se despacha: 1000 · A compra: 13 · Queda pendiente: 0» (casilla marcada) y «1000 · 3 · 10» (desmarcada); (3) confirmar con la casilla desmarcada → requisición `por_despachar`, `solicitud_compra` con SOLO el renglón «Clavos» (3); el faltante de TIES 55CM (10) no se envió a compra.
- Qué NO se probó: dotación con cantidad/talla (el QA flota elevado no tiene módulo RRHH; falta un usuario QA de RRHH); PDF con 40 renglones; contenido visual del PDF; actualización in-app; iOS; casilla marcada + confirmar de punta a punta.
- Efectos en dev: creada REQ-009034 (es_prueba) y aprobada con el faltante pendiente. Nada en prod.
- Resultado: OK parcial en dev (EF4 y EF6 ok; EF5 sin probar en dispositivo). **Falta el OK de Xaviel.**
- Fecha: 2026-12-07
