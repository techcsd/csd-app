# Release 2.84.2 — Acceso visible a CSD Chat (Inicio y Perfil) + APK de CSD Chat descargable
- Equipo/dispositivo: ninguno (sin teléfono por ADB en la sesión). Probado por Claude el 2026-12-21 con build y pruebas automáticas.
- Versión de origen: **2.84.1** (= prod). La actualización in-app 2.84.1 → 2.84.2 queda SIN probar en teléfono (CL4/CP5).
- Qué se probó: `npm run build` (guardas i18n y estilo verdes) y `ng test` (307 verdes); APK dev firmado canal apk de CSD App y de CSD Chat; descarga del APK de chat desde el bucket del entorno (HTTP 200).
- Qué cambia: enlace «CSD Chat» en Inicio y sección en Mi perfil (no se muestra dentro de CSD Chat); misma lógica que el ícono de Mensajes (abre la app o /instalar). Se publica el APK de CSD Chat (sin push hasta que Xaviel agregue el cliente Firebase).
- No se pudo verificar: apertura de la app instalada vía AppLauncher y flujo «Agregar a inicio» en iPhone, en dispositivo real.
- Resultado: OK parcial (automático); sin prueba en dispositivo.
- Fecha: 2026-12-21

OK: 2026-12-21 publicación a prod autorizada por Xaviel («i allowed u to do it. i give u my ok and my --yes»), antes de la prueba en teléfono.
