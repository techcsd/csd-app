# Release 2.84.3 — Push de CSD Chat (Firebase com.constructorasd.csdchat)
- Equipo/dispositivo: ninguno (sin teléfono por ADB en la sesión). Probado por Claude el 2026-12-22 con build y pruebas automáticas.
- Versión de origen: **2.84.2** (= prod). La actualización in-app 2.84.2 → 2.84.3 queda SIN probar en teléfono (CL4/CP5).
- Qué se probó: apps Firebase creadas en csd-core (com.constructorasd.csdchat y .dev) y google-services.json con 4 clientes; build y ng test; APK de CSD Chat compilado con CHAT_PUSH_CONFIGURADO=true (se calcula desde el JSON); candado de versión/canal.
- Qué cambia: sin cambios de código; el APK de CSD Chat ahora se empaqueta con su cliente Firebase y registra push (producto csd_chat). CSD App no cambia.
- No se pudo verificar: recepción real de push en un teléfono con CSD Chat instalada (en dev el push está apagado por diseño).
- Resultado: OK parcial (automático); sin prueba en dispositivo.
- Fecha: 2026-12-22

OK: 2026-12-22 publicación a prod autorizada por Xaviel («si todo esto lo puedes hacer por tu cuenta…», login de Firebase hecho por él), antes de la prueba en teléfono.
