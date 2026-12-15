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

## Pruebas adicionales en teléfono (2026-12-15, Xiaomi, APK dev 2.82.1)
- [x] **EI8 visor de fotos:** Expediente › Fotos de evidencia justo bajo los datos; tocar una foto abre pantalla completa («1 / 5», nombre, flechas ← →, «Descargar / Compartir», «Reemplazar»). Con una imagen real subida a dev la foto se ve; «Descargar / Compartir» abre la hoja de compartir con `Papolo-persona.jpg`.
- [x] **EI3b/EI9 carnet:** sin banda azul, QR grande, debajo de la evidencia. «Compartir / Imprimir carnet» genera `carnet-CSD-000005.pdf` y abre la hoja de compartir. (Páginas del PDF: solo por prueba unitaria; la vista previa de impresión de Android no mostró páginas.)
- [x] **EI7 registro completo:** paso de fotos = persona + pared (documento en su paso); paso Carnet = vista previa del carnet («Carnet pendiente») + «Entrega del carnet (opcional)» con foto del carnet.
- [x] **EI12:** dev tiene solo 295 artículos → no se puede probar con datos reales; añadida `paginar.spec.ts` (2.500 filas, 1.000 exactas, vacío, error) → 246 pruebas verdes.
- [ ] **EI5 registro bloqueado por veto: NO verificable en dev.** `personal_obra_veto_consultar` en dev devuelve `vetado:false` para un veto vigente (`DEMO Vetado`, `es_prueba`) incluso con `p_proyecto_id` de una obra de prueba (`veto_coincidencias(..., p_es_prueba:=true)` sí lo encuentra). Pendiente de SGC revisar la función en dev. Corrección de la app (pendiente de publicar): ahora manda `p_telefono` y `p_proyecto_id` al servidor (contrato SGC-170; sin `p_proyecto_id` el servidor oculta los vetos de prueba).
