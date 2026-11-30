# Release 2.78.1
- Equipo/dispositivo: Xiaomi M2101K6G (Redmi Note 10), APK dev (com.constructorasd.csdapp.dev), conectado por ADB; usuario QA de dev.
- Versión de origen: 2.78.0 (dev). La 2.78.1 se instala sobre la 2.78.0 con `adb install -r`; la actualización in-app no se prueba en esta versión (el mecanismo no cambió; el permiso de «apps desconocidas» de MIUI pide marcar «asumo todas las consecuencias» y no se acepta en nombre de Xaviel).
- Qué cambia: en «Por despachar», si el servidor niega el detalle de una requisición (42501 / «No autorizado»), la hoja dice «No tienes permiso para ver el detalle de esta requisición. Avísale a tu supervisor.» en lugar de «Revisa la conexión». Contexto: reporte de Manolo Durán (iPhone). La causa real (10 choferes veían la lista pero no el detalle) se corrigió en el servidor con `sql/2026-11-30-ec-requisicion-detalle-despachantes.sql` (SGC, ya en dev y prod); esta versión solo corrige el mensaje.
- Qué se probó: `ng test` (160 pasan; `esSinPermiso` con 4 casos), `npm run build` con todos los guards y traducciones en/ht. En el servidor, con 43 usuarios reales de prod: los que ven la lista abren el detalle.
- Qué NO se probó: el mensaje nuevo en un teléfono (hoy ningún usuario con acceso a la lista recibe ya 42501; solo se vería en un rol sin permiso); iOS/PWA.
- Resultado: OK con las salvedades de arriba
- Fecha: 2026-11-30
**OK de Xaviel** (2026-11-30): pidió arreglar también el mensaje en la app («yes, fix the message in the app too»).
