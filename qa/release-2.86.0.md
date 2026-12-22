# Release 2.86.0 — «Conduces por cerrar» (EL3.4)
- Equipo/dispositivo: ninguno todavía. El cable del teléfono (Samsung `R58M95G8L3J`) falló el 2026-12-22, así que NO se probó en un equipo real.
- Versión de origen: **2.85.2** → **2.86.0** por la ruta in-app: **NO probada por Claude** (el cable del teléfono falló); la prueba en teléfono la hará Xaviel después de publicar.
- Qué se probó (sin teléfono): `ng test` (328), `npm run build`; contrato de SGC en **dev** con sesión QA: `conduces_por_cerrar` lista (7 filas), `cerrar_conduces_administrativo` con motivo corto → P0001, con usuario no admin → 42501, con admin cierra 1 y repetirlo aborta con P0001 «no está pendiente» (todo-o-nada). Ambas funciones existen también en prod (anon: lista `[]`, cerrar `42501`).
- Resultado: sin prueba en teléfono; contrato de SGC y pantalla verificados por tests, build y RPC en dev.
- Fecha: 2026-12-22

OK: 2026-12-22 publicación a prod autorizada por Xaviel ("MANDA TODO A PROD"), asumiendo él mismo la prueba en teléfono después.

## Pendiente (Xaviel, con 2.86.0 instalado en prod)
- [ ] Actualización in-app 2.85.2 → 2.86.0 en el teléfono.
- [ ] Como admin: Transporte › Conduces › «Por cerrar»: marcar 1–2, motivo, cerrar; la lista se actualiza.
- [ ] Como inventario no admin: ve la lista, sin casillas ni botón de cierre.
- [ ] Sin señal: el botón avisa y no cierra.
