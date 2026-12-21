# Release 2.85.2 — voz sin IA activada: se trata como «sin consentimiento»
- Equipo/dispositivo: Samsung (adb `R58M95G8L3J`). Probado por Claude el 2026-12-21 en dev (`com.constructorasd.csdapp.dev`) y en **prod** (`com.constructorasd.csdapp`, usuario QA «desarrollador»).
- Versión de origen: **2.73.4** → **2.85.1** (prod) por la ruta **in-app** (banner «Nueva versión» → Actualizar ahora → Instalar): **OK**, sin perder la sesión ni los datos. (Un primer intento falló porque se relanzó la app mientras Google Play Protect verificaba; el segundo, sin tocar nada, terminó en 2.85.1.) 2.85.1 → 2.85.2 se prueba igual al publicarse.
- Qué se probó: `ng test` (325), build; en prod con 2.85.1 el reporte por voz mostró «No pudimos entender tu nota ahora» porque el servidor responde 403 `sin_consentimiento_ia` para el usuario QA (no activó la IA) → este release lo trata como sin consentimiento; en dev, regresión del autollenado con 2.85.2.
- Resultado: OK (dev + prod parcial); ver pendientes.
- Fecha: 2026-12-21

OK: 2026-12-21 publicación a prod autorizada por Xaviel («prueba todo tú y en prod, y envía todo a prod ya si todo está bien»).

## Probado en prod (Samsung, usuario QA «desarrollador», 2.85.2)
- [x] Actualización in-app 2.73.4 → 2.85.1 y 2.85.1 → 2.85.2: banner → Actualizar ahora → Instalar (+ «Analizar app» de Play Protect la 2ª vez). Datos y sesión intactos. **No relanzar la app mientras Play Protect verifica** (rechaza la instalación).
- [x] Sin IA activada: aviso «Enviaremos tu nota tal cual…», el reporte llega con  y el audio guardado (reporte de prueba «QA prueba voz sin IA»: **descartarlo a mano**, la conexión SGC pedía re-autenticarse).
- [x] Con IA activada (Perfil › Asistente con IA): transcribe y llena título, descripción y «Esto entendimos». No se envió ese segundo reporte.
- [ ] Sin probar: transferencia sin vehículo, combustible tras el hotfix el1, tope de 3:00, reporte sin señal en prod.
