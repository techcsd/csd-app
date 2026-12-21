# Release 2.85.1 — reporte por voz sin señal: título y descripción se llenan solos
- Equipo/dispositivo: Samsung (adb `R58M95G8L3J`), app dev `com.constructorasd.csdapp.dev` contra `sgc-dev`, usuario QA «desarrollador». Probado por Claude el 2026-12-21.
- Versión de origen: **2.85.0** (ya en prod). La actualización in-app 2.85.0 → 2.85.1 **NO se probó** (se instaló con `adb install -r`).
- Qué se probó: `ng test` (323) y build; en teléfono: reporte por voz **sin señal** (wifi y datos apagados) enviado sin escribir → llegó con título/descripción vacíos para SGC (`voz_estado='pendiente'`) → tras el cron de SGC quedó `listo` con la descripción transcrita (antes de este arreglo la descripción se quedaba con un texto de relleno de la app).
- Resultado: OK (automático + teléfono en dev); sin probar la actualización in-app.
- Fecha: 2026-12-21

OK: 2026-12-21 publicación a prod autorizada por Xaviel («si todo está bien … envíalo a prod»); arreglo de 2.85.0 ya en prod.

## Casillas pendientes en teléfono real (prod)
- [ ] Actualización in-app 2.85.0 → 2.85.1.
- [ ] Reporte por voz con señal en prod (autollenado) y sin señal (se completa solo).
- [ ] Sin consentimiento de IA; transferencia sin vehículo; combustible tras el hotfix el1.
