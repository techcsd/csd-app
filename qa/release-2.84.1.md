# Release 2.84.1 — Mi agente / Calendario / push alineados con el contrato real de SGC 174
- Equipo/dispositivo: ninguno (sin teléfono por ADB en la sesión). Probado por Claude el 2026-12-19 con pruebas automáticas y contra el backend real.
- Versión de origen: **2.84.0** (= prod). La actualización in-app 2.84.0 → 2.84.1 queda SIN probar en teléfono (CL4/CP5).
- Qué se probó: `npm run build` y `ng test` (307 verdes, con spec nuevo del contrato real); APK dev firmado canal apk (candado 2.84.1); script de contrato contra **dev** con usuario QA: `agente_mi_panel`, `agente_recordatorio_crear` → `posponer(p_minutos)` → `hecho`, `agente_ajustes_guardar`, `agente_mi_equipo`, `agente_conversacion_mia`, `calendario_mi_estado`, `calendario_mis_eventos`, `push_registrar_producto(p_tipo,p_clave,p_producto)`, lectura de `agente_informes_personales` (todo OK). Firmas verificadas también en **prod** (solo SELECT sobre pg_proc).
- Qué cambia: la app llamaba a firmas inventadas (`p_id`, `p_cuando`, `agente_entrega_manual`, `p_token`) y leía un panel con otra forma; ahora usa las reales.
- No se pudo verificar: evidencia por foto de «Ya lo entregué» (ahora sube a `sgc-mensajes/<mi conversación>/…`; el bucket `sgc-agente` no existe), PDF de reportes (aún no hay ninguno generado), notificación local sin señal, push por producto en teléfono, CSD Chat Android (falta Firebase).
- Resultado: OK parcial (automático + backend); sin prueba en dispositivo.
- Fecha: 2026-12-19

OK: 2026-12-19 publicación a prod autorizada por Xaviel («you have my OK for everything… continue without my inputs»), antes de la prueba en teléfono.
