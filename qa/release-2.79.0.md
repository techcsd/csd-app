# Release 2.79.0
- Equipo/dispositivo: **PENDIENTE** — sin probar en dispositivo (ronda EF, 4-dic-2026).
- Versión de origen: **PENDIENTE** (2.78.2 en prod; debe probarse la actualización in-app desde ahí).
- Qué se probó: solo unit tests (`requisicion-modo.spec.ts`, 7 casos nuevos) + `npm run build` + `npm run test:canal`. NO probado: aprobar con la casilla desmarcada/marcada contra dev, resumen exacto, bloqueo de renglón sin catálogo, «Compartir PDF» en Android (1 y 40 renglones), dotación con cantidad/talla (y foto + talla).
- Qué cambia: EF4 (faltante a compra explícito + resumen + bloqueo sin catálogo), EF6 (Compartir PDF), EF5 (dotación cantidad/talla). Orden de despliegue: SGC primero (`2026-12-04-ef4-*`, `ef5-*`), app después.
- Resultado: PENDIENTE de prueba de Xaviel en dev.
- Fecha: 2026-12-04
