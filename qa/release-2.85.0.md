# Release 2.85.0 — Reportar con nota de voz (EL2) + mensaje claro de transferencia sin vehículo (EL-H1)
- Equipo/dispositivo: Samsung (adb `R58M95G8L3J`, 720×1560), app `com.constructorasd.csdapp.dev` contra `sgc-dev`, usuario QA «desarrollador». Probado por Claude el 2026-12-21.
- Versión de origen: **2.84.4** (= prod). **La actualización in-app 2.84.4 → 2.85.0 NO se probó en teléfono**: el teléfono tenía 2.81.3-dev y se instaló la 2.85.0 con `adb install -r` (no es la ruta in-app). Queda por probar con un usuario real al llegar a prod (CL4/CP5).
- Qué se probó: build, `ng test` (322) y prueba manual en el teléfono contra dev (detalle abajo).
- Resultado: **OK parcial** — flujos de voz verificados en dev; sin probar: actualización in-app, sin consentimiento de IA, transferencia sin vehículo, combustible tras el hotfix.
- Fecha: 2026-12-21

OK: 2026-12-21 publicación a prod autorizada por Xaviel («si todo está bien … envíalo a prod»), tras probar en dev con el teléfono conectado.

## Probado en teléfono (dev)
- [x] Reportar → «Toca y cuéntalo con tu voz» pide micrófono, graba, muestra reproductor y «Grabar de nuevo».
- [x] Con señal + consentimiento IA: transcribe (`transcribe-now`) → edge `reporte-desde-voz` llena título/descripción y «Esto entendimos»; al enviar queda `origen='voz'`, `voz_estado='listo'`, transcripción y resumen guardados, audio en el bucket `reportes`.
- [x] Mis reportes: chip «Nota de voz», resumen (también cuando el servidor lo guarda como objeto) y «Escuchar mi nota» reproduce el audio (0:17).
- [x] **Sin señal (wifi y datos apagados):** aviso «Sin señal. Tu reporte se llenará solo cuando llegue», enviar sin escribir → pantalla «Guardado» → al volver la red llega con `voz_estado='pendiente'`, asunto «Reporte por voz», audio de 7 s.
- [x] Pantalla «Esto cambió» (novedades 2.85.0) y versión 2.85.0 en Mi perfil.
- [ ] Servidor termina de llenar el reporte sin señal (cron de SGC) — no esperado a la hora de cierre de esta prueba.
- [ ] Tope de 3:00 de grabación (no se grabó 3 min).
- [ ] Sin consentimiento de IA (el usuario QA tiene consentimiento).
- [ ] Transferencia de conduce sin vehículo asignado (mensaje «Necesitas un vehículo…»).
- [ ] Registrar combustible tras el hotfix el1 de SGC.
- [ ] Actualización in-app 2.84.4 → 2.85.0.
- [ ] Pantalla de rescate al arrancar con `causa:'rescate_<tipo>'` en Errores.

## Notas
- La voz de prueba fue silencio (el servidor transcribe «Gracias.»): valida el flujo, no la calidad de la transcripción.
- Contrato con SGC verificado contra `sgc-dev`: `crear_reporte_app(p_audio_path, p_audio_duracion, p_voz_*)` sin `p_origen`; edge responde `{ok, reporte:{tipo:'bug'|…}}`; la ruta del audio queda en `reportes_usuario.voz_audio_path` (no en `audio_notas`).
