# Release 2.74.0
- Equipo/dispositivo: Xiaomi M2101K6G (conectado por ADB, probado por Claude con el APK dev y con Chrome del equipo contra el código local).
- Versión de origen: 2.72.0-dev (APK dev instalado en el teléfono). La actualización in-app se probó DESDE esa versión, no desde 2.73.4.
- Qué se probó: (1) actualización in-app 2.72.0 → 2.74.0 en el APK dev (banner → «Actualizar ahora» → permiso de instalar apps → Play Protect «Analizar app» → Instalar; sesión y PIN sobrevivieron; la app arranca y entra al Home). (2) En Chrome del teléfono (dev, usuario gerencia): Inventario › Registrar salida (carrito, resumen, almacén, stock «Hay 1,000 unidad…», sin selector de ubicación porque ningún almacén tiene subdivisiones), Conteos y ajustes (196 artículos, sin errores), detalle de conduce (aparece Imprimir; en Chrome Android abría la descarga, se corrigió a la hoja de compartir del sistema y se verificó que trae el icono de imprimir), Tecnología › Agentes (carga sin error con rol gerencia).
- Qué NO se probó: selector de ubicación con un almacén de varias ubicaciones (no hay datos en dev), entrada de inventario, el guard de agentes con un usuario sin rol de tecnología, offline/modo avión, push, GPS en segundo plano, la actualización in-app desde 2.73.4 de prod, iOS. El flujo con ubicación elegida depende de que SGC agregue `p_ubicacion_*` a `registrar_salida_app`/`registrar_entrada_app` (hoy ningún almacén tiene subdivisiones, así que no se activa).
- Resultado: OK (con las salvedades de arriba).
- Fecha: 2026-11-28

**OK de Xaviel** (2026-11-28): «test it then if its ok send to prod».
