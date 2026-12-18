# Release 2.83.2 — cierre de la grabadora de reuniones (paridad SGC 1.246.1)
- Equipo/dispositivo: ninguno. El cable USB del teléfono de Xaviel falló durante la sesión y `adb devices` salió vacío. Probado por Claude 2026-12-18 solo con pruebas automáticas.
- Versión de origen: **2.83.1** (= prod). La actualización in-app desde 2.83.1 queda SIN probar en teléfono (CL4/CP5).
- Qué se probó: `npm run build` (prebuild completo, bundle inicial 1,46 MB) y `ng test` 279/279 verdes (spec nuevo `error-edge.util.spec.ts`); APK dev 2.83.2 firmado, registrado y publicado en dev.
- Qué cambia: texto del aviso al grabar con los 90 días; lectura de `{error, codigo}` de `reunion-procesar` (sin saldo / sin voz en palabras simples); «Pregúntale» llama a `reunion-preguntar` con `historial`; `docs/TIENDAS-DATOS.md` nombra a Groq.
- Pendiente de probar en teléfono (lo hará Xaviel después): aviso nuevo en pantalla, error de transcripción legible, «Pregúntale» con una pregunta de seguimiento, actualización in-app 2.83.1 → 2.83.2. Sigue sin verse un acta con IA generada (depende del saldo de transcripción de SGC).
- Resultado: OK parcial (automático); sin prueba en dispositivo.
- Fecha: 2026-12-18

OK: Xaviel autorizó subir 2.83.2 a prod el 2026-12-18 ("sigamos sin esa prueba, ya lo probaré luego").
