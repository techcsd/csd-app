# Release 2.83.1 — arreglo del .zip de Claude
- Equipo/dispositivo: Xiaomi de Xaviel (Android 13), APK dev 2.83.1 instalado por adb. Probado por Claude 2026-12-17.
- Versión de origen: **2.83.0** (= prod). Instalado por adb sobre 2.83.0; la actualización in-app queda sin probar.
- Qué se probó: causa raíz del bug en 2.83.0: supabase.functions.invoke() lee como texto todo lo que no sea octet-stream/pdf y destruía los bytes del .zip (en el archivo bajado aparecían bytes EF BF BD y el zip no abría). Arreglo con fetch directo + arrayBuffer y verificación de la firma PK. Se verifica en el teléfono bajando el paquete y abriendo el zip en la PC.
- Resultado: **OK parcial.** Con 2.83.0 en el teléfono el .zip bajó corrupto (reproducido). Con 2.83.1 la descarga no se pudo repetir en el teléfono (adb se desconectó); se verificó contra la edge de dev: responde application/zip válido (unzip -t sin errores) y el arreglo lo lee como arrayBuffer.
- Fecha: 2026-12-17

OK: Xaviel pidió sacar el arreglo 2.83.1 a prod el 2026-12-17 (mensaje «fix it and send it to prod, fast»).
