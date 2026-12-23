# Release 2.87.3 — Gestor de alquiler por rol propio (hotfix)
- Equipo/dispositivo: ninguno (cable USB roto). Sin prueba en teléfono.
- Versión de origen: **2.87.2** → **2.87.3** por la ruta in-app: NO probada por Claude.
OK: 2026-12-23 publicación a prod autorizada por Xaviel ("send it as a hotfix, we need this right now").
- Qué se probó: `ng test` 413/413; SQL hf3 aplicado en dev y prod (sgc.alquiler_gestor = admin o rol distinto del externo con módulo alquiler).
- Resultado: sin prueba en teléfono.

## Casillas
- [ ] Raykler (logística + externo): ve Inicio completo, tarjeta Alquiler y todos los contratos como gestor.
- [ ] Papo (chofer + externo) sigue siendo operador, no gestor.
- [ ] Actualización in-app 2.87.2 → 2.87.3.
