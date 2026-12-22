# Release 2.86.0 — «Conduces por cerrar» (EL3.4)
- Equipo/dispositivo: ninguno todavía. El cable del teléfono (Samsung `R58M95G8L3J`) falló el 2026-12-22, así que NO se probó en un equipo real.
- Versión de origen: pendiente (la actualización in-app **2.85.2 → 2.86.0** debe probarse en el teléfono antes de prod).
- Qué se probó (sin teléfono): `ng test` (328), `npm run build`; contrato de SGC en **dev** con sesión QA: `conduces_por_cerrar` lista (7 filas), `cerrar_conduces_administrativo` con motivo corto → P0001, con usuario no admin → 42501, con admin cierra 1 y repetirlo aborta con P0001 «no está pendiente» (todo-o-nada). Ambas funciones existen también en prod (anon: lista `[]`, cerrar `42501`).
- Resultado: pendiente de prueba en teléfono (pantalla, selección, hoja de motivo, confirmación, cierre).
- Fecha: 2026-12-22

## Pendiente antes de prod
- [ ] Actualización in-app 2.85.2 → 2.86.0 en el teléfono.
- [ ] Como admin: Transporte › Conduces › «Por cerrar»: marcar 1–2, motivo, cerrar; la lista se actualiza.
- [ ] Como inventario no admin: ve la lista, sin casillas ni botón de cierre.
- [ ] Sin señal: el botón avisa y no cierra.
