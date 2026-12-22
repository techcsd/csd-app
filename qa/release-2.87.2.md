# Release 2.87.2 — Rol de alquiler en choferes (hotfix)
- Equipo/dispositivo: ninguno (cable USB roto). Sin prueba en teléfono.
- Versión de origen: **2.87.1** → **2.87.2** por la ruta in-app: NO probada por Claude.
OK: 2026-12-22 publicación a prod autorizada por Xaviel ("eso es hotfix, debe subirse hoy ahora a prod rápido").
- Qué se probó: `ng test`, `npm run build`; en prod (solo lectura/SQL): alquiler_es_externo(Papo)=false, es_externo=false, Papo asignado a ALQ-00004; prueba de aislamiento em10 en prod OK.
- Resultado: sin prueba en teléfono.

## Casillas
- [ ] Papo (chofer + rol de alquiler): entra, ve Inicio de chofer completo y la tarjeta Alquiler con el Manitou.
- [ ] Un usuario SOLO con el rol externo sigue viendo únicamente Alquiler.
- [ ] Actualización in-app 2.87.1 → 2.87.2.
