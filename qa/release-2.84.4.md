# Release 2.84.4 — CSD Chat sin permisos de ubicación ni servicios en segundo plano
- Equipo/dispositivo: ninguno (sin teléfono por ADB en la sesión). Probado por Claude el 2026-12-22 con build y revisión del manifest fusionado.
- Versión de origen: **2.84.3** (= prod). La actualización in-app 2.84.3 → 2.84.4 queda SIN probar en teléfono (CL4/CP5).
- Qué se probó: build y ng test; overlay android/app/src/chat/AndroidManifest.xml; manifest fusionado de CSD Chat (play y apk) sin ACCESS_*_LOCATION, FOREGROUND_SERVICE*, BackgroundGeolocationService ni MeetingRecorderService; CSD App no cambia (manifest principal intacto).
- Qué cambia: solo el manifest del producto chat. Necesario para Google Play (formulario de Seguridad de datos de Chat sin ubicación).
- No se pudo verificar: arranque de CSD Chat instalada en teléfono real tras quitar los permisos.
- Resultado: OK parcial (automático); sin prueba en dispositivo.
- Fecha: 2026-12-22

OK: 2026-12-22 publicación a prod autorizada por Xaviel («prepara el AAB y las respuestas de privacidad, haz todo»), antes de la prueba en teléfono.
