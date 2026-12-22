# Release 2.87.1 — Alquiler solo con foto del horómetro (hotfix)
- Equipo/dispositivo: ninguno (cable USB roto). Sin prueba en teléfono.
- Versión de origen: **2.87.0** → **2.87.1** por la ruta in-app: NO probada por Claude.
OK: 2026-12-22 publicación a prod autorizada por Xaviel ("send it as a hotfix, we need this right now"); se publica a prod cuando SGC (migración hf + edge + web) esté en prod.
- Qué se probó: `ng test` (413), `npm run build` con guardianes, la edge `alquiler-leer-horometro` en DEV con una imagen sintética (leyó 1234.5, confianza 0.95).
- Resultado: sin prueba en teléfono.

## Casillas (las marca Xaviel)
- [ ] Operador: elige motivo, toma foto del horómetro, ve «Leímos X h», confirma y envía; sale por el outbox sin señal (escribe el número a mano).
- [ ] Hoy: horas calculadas y lista de lecturas del día.
- [ ] Combustible: foto del horómetro + galones + conduce opcional.
- [ ] SGC web: horas por día/semana en el panel, y el vehículo en Flota sube su horómetro.
- [ ] Actualización in-app 2.87.0 → 2.87.1.
