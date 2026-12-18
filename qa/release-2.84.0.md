# Release 2.84.0 — Mi agente, Calendario y CSD Chat (EK)
- Equipo/dispositivo: ninguno todavía (sin teléfono por ADB en la sesión). Probado por Claude 2026-12-18 solo con pruebas automáticas y compilación.
- Versión de origen: **2.83.2** (= prod). La actualización in-app 2.83.2 → 2.84.0 queda SIN probar en teléfono (CL4/CP5).
- Qué se probó: `npm run build` (prebuild completo) y `ng test` (intérprete de frases, modelo de calendario, producto/rutas de chat); APKs debug de los 4 flavors (csd/chat × dev/prod) compilados y `applicationId` comprobado con aapt2; PWA de chat construida en dev (manifest «CSD Chat DEV», marca del producto).
- Qué cambia: Mi agente, Calendario, CSD Chat (PWA + APK aparte), avisos por producto, reportes del agente en la app.
- **Backend:** el contrato de SGC 174 (agentes personales, calendario espejo, push por producto) **aún no está en dev ni en prod**: las pantallas muestran «se está preparando» hasta que el padre aplique la migración. Propuesta de capa RPC: `sql-para-sgc/2026-12-18-ek-contrato-app-agente.sql`.
- Pendiente de probar en teléfono (cuando exista el backend): Mi agente con datos reales; «Recuérdame mañana a las 8…» por voz **en modo avión** y que suene; calendario (cambio en Google visible en < 1 min con la app abierta); CSD Chat instalado junto a CSD App (dos íconos, aviso de mensaje solo en CSD Chat; requiere Firebase del paquete nuevo); PWA instalada en iPhone y PC; actualización in-app desde 2.83.2.
- Resultado: OK parcial (automático); sin prueba en dispositivo.
- Fecha: 2026-12-18
