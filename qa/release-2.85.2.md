# Release 2.85.2 — voz sin IA activada: se trata como «sin consentimiento»
- Equipo/dispositivo: Samsung (adb `R58M95G8L3J`). Probado por Claude el 2026-12-21 en dev (`com.constructorasd.csdapp.dev`) y en **prod** (`com.constructorasd.csdapp`, usuario QA «desarrollador»).
- Versión de origen: **2.73.4** → **2.85.1** (prod) por la ruta **in-app** (banner «Nueva versión» → Actualizar ahora → Instalar): **OK**, sin perder la sesión ni los datos. (Un primer intento falló porque se relanzó la app mientras Google Play Protect verificaba; el segundo, sin tocar nada, terminó en 2.85.1.) 2.85.1 → 2.85.2 se prueba igual al publicarse.
- Qué se probó: `ng test` (325), build; en prod con 2.85.1 el reporte por voz mostró «No pudimos entender tu nota ahora» porque el servidor responde 403 `sin_consentimiento_ia` para el usuario QA (no activó la IA) → este release lo trata como sin consentimiento; en dev, regresión del autollenado con 2.85.2.
- Resultado: OK (dev + prod parcial); ver pendientes.
- Fecha: 2026-12-21

OK: 2026-12-21 publicación a prod autorizada por Xaviel («prueba todo tú y en prod, y envía todo a prod ya si todo está bien»).

## Pendiente (prod, con 2.85.2 instalado)
- [ ] QA prod con la IA activada (Perfil › Asistente con IA): autollenado con voz.
- [ ] QA prod sin IA: aviso «Enviaremos tu nota tal cual…» y el audio llega con `voz_estado='sin_consentimiento'`.
