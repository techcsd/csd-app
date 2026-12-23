# Release 2.87.8 — Alquiler: botón y robot de Compa; «Esto cambió» con los cambios reales
- Equipo/dispositivo: Xiaomi M2101K6G (adb 6dbf1af4), CSD App prod 2.87.7, sesión admin de Xaviel. Probado por Claude con adb el 2026-12-23 (solo lectura, sin enviar reportes).
- Versión de origen: **2.87.7** → **2.87.8** (CSD App y CSD Chat). La actualización in-app de CSD Chat 2.87.7 → 2.87.8 es la primera que usa la ruta `/actualizar` corregida: se prueba con esta versión.
OK: 2026-12-23 publicación a prod autorizada por Xaviel ("si, dale. haz todo" tras el informe de la prueba de Alquiler).
- Hallado en la prueba de Alquiler (2.87.7): el botón «Registrar combustible» salía a medio ancho (`.alqc__acciones` era una rejilla de 2 columnas con 1 solo botón); el robot de Compa tapaba la esquina de «Guardar combustible» (faltaba `reservarEspacioCompa`); «Esto cambió» mostraba el texto de 2.87.3 (`CAMBIOS_CURADOS` sin actualizar desde entonces).
- Corregido: rejilla de 1 columna; `reservarEspacioCompa(76)` en la pantalla de combustible; `CAMBIOS_CURADOS` con los cambios de 2.87.5–2.87.8.
- No probado: foto + lectura IA del horómetro y envío de reportes (crearía datos reales en el contrato ALQ-00004); vista del operador externo.
- Resultado: pendiente de que Xaviel lo repita en su teléfono.

## Casillas
- [ ] Alquiler > máquina: «Registrar combustible» a todo el ancho.
- [ ] Combustible de la máquina: el robot de Compa no tapa «Guardar combustible».
- [ ] «Esto cambió» de 2.87.8 muestra los cuatro cambios nuevos.
- [ ] CSD Chat 2.87.7 → 2.87.8 desde el banner, sin adb.
