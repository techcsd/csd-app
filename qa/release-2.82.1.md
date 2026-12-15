# Release 2.82.1 — cierre de la ronda EI (app)
- Equipo/dispositivo: Xiaomi M2101K6G (APK dev, ADB). iPhone/PWA: **sin probar**.
- Versión de origen: **2.82.0** (la actualización se probó con `adb install -r` del APK dev 2.82.1 sobre la 2.82.0 ya instalada).
- Qué se probó (2026-12-15, usuario QA `qa-device-admin`, dev):
  - [x] Tile «Pase de lista» en el hub Ingeniería (y en Inicio para quien no tiene el hub): abre la pantalla.
  - [x] Carnet de otra obra (`4`): «Registrado en otra obra» con el nombre real de la obra (arreglo de «Obra: —»).
  - [x] Carnet vetado (`901`): «Persona vetada» + motivo, sin opción de marcar.
  - [x] Carnet inactivo (`903`): «Inactivo o carnet reemitido». Carnet inexistente: «No existe».
  - [x] Escáner nativo (ML Kit) abre la cámara (no se escaneó un QR real).
  - [x] Sin señal (Wi-Fi + datos apagados): banner «Sin señal…», resuelve de la lista descargada y marca; al volver la señal el outbox queda vacío sin errores.
  - [x] «No es la persona de la foto»: ANTES quedaba atascado en el outbox (el RPC del contrato SGC-170 no existe); AHORA llega como reporte de error de la app (`app_error_reports`) y el outbox queda limpio.
- No probado en teléfono: PDF del carnet, registro bloqueado por veto, «Entrega del carnet», visor de fotos, EI12 con >1000 filas, iPhone, escaneo de un QR real.
- Pendiente de SGC (no es de este release): contrato 170 (`personal_obra_verificar_carnet`, `…pase_lista_marcar`, `…pase_lista_no_coincide`, `…veto_excepcion_crear`, `coincide_por`/`bloquea`): 404 en dev y prod; la app degrada.
- Resultado: OK (lo probado).
- Fecha: 2026-12-15

**OK de Xaviel** 2026-12-15: pide llevar 2.82.1 a prod («send it to prod too»).
