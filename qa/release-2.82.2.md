# Release 2.82.2 — veto: teléfono y obra en la consulta (app)
- Equipo/dispositivo: Xiaomi M2101K6G (APK dev, ADB). iPhone/PWA: sin probar.
- Versión de origen: **2.82.1** (dev y prod).
- Qué se probó: `npm run build` + prebuild, `ng test` 246/246 (nueva `paginar.spec.ts`). El cambio es solo de parámetros del RPC `personal_obra_veto_consultar` (`p_telefono`, `p_proyecto_id`, contrato SGC-170 ya presente en prod). En el teléfono el flujo de registro llega hasta el paso Carnet; **el bloqueo por veto no se pudo verificar en dev** (la función de dev devuelve `vetado:false` para un veto vigente de prueba; pendiente de SGC). La actualización 2.82.1→2.82.2 se instala con `adb install -r`.
- Resultado: OK (build/tests); bloqueo end-to-end pendiente de SGC.
- Fecha: 2026-12-15

**OK de Xaviel** 2026-12-15: «sure, do it» (publicar 2.82.2 a prod).
