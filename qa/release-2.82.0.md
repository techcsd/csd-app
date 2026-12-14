# Release 2.82.0 — ronda EI (PROMPT-171, app)
- Equipo/dispositivo: **sin probar en teléfono** (sesión sin ADB/iPhone). Pendiente: Galaxy A20 (APK dev) + iPhone (PWA `app-dev.`).
- Versión de origen: **2.81.3** (dev) / 2.81.2 (prod) → **2.82.0**.
- Qué se probó (automático): `npm run build` (prebuild completo: tokens, tropos, i18n 99.98 %, pickers) sin errores; `ng test` 242/242 (nuevas: parser del QR del carnet, PDF carta = 1 página / CR80 = 2).
- Casillas por ID (todas **sin probar en dispositivo**):
  - [ ] **EI3** Pase de lista (Personal › «Pase de lista»): escanear 3 carnets — de la obra (verde «Es de esta obra», foto grande, «Marcar presente»), de otra obra («Registrado en otra obra», sin marcar), vetado («Persona vetada» + motivo). «Escribir número» (`CSD-000123` o `123`). Contador «N / M presentes hoy» sube. «No es la persona de la foto» encola el reporte. Vibración + tono por resultado (botón 🔊/🔇).
  - [ ] **EI3 sin señal:** abrir la pantalla con señal (descarga la lista), modo avión, escanear un carnet de la lista → resuelve; marcar → «se enviará al volver la señal»; al volver la señal sale de «Pendientes» y aparece en el levantamiento de hoy. Carnet que no está en la lista → «Ese carnet no está en la lista descargada».
  - [ ] **EI3b/EI9** Expediente › Carnet: sin banda azul, QR grande. «Compartir / Imprimir carnet» → PDF carta de **1 página** con frente y dorso a tamaño real y línea de corte (medir con regla: 85.6 × 54 mm). «Impresora de carnets (CR80)» → 2 páginas. Dorso sin teléfono inventado.
  - [ ] **EI5** Registro: escribir nombre+apellido de una persona vetada (sin cédula) y pulsar Siguiente → banner «Registro bloqueado: coincide con una persona vetada · Coincide: nombre», no avanza. Con cédula vetada igual. Admin/legal: «Es otra persona (con motivo)». Ficha de obra › «Personas vetadas en esta obra»: nombre, motivo en insignia, quién/cuándo.
  - [ ] **EI4** Tocar cualquier barra de búsqueda: borde naranja + halo marcado.
  - [ ] **EI6** Personal › buscar «Mesie Bonjour» con filtro «Activos»: si está inactivo/oculto sale el aviso «coincide con N persona(s)…» + «Mostrar coincidencia»; interruptor «Ver registros de prueba» (admin).
  - [ ] **EI7** Registro completo: el paso de fotos pide persona, documento (paso previo) y pared; «Entrega del carnet (opcional)» aparece en el paso Carnet; rápido: «Persona con su cédula». «Le falta: Foto» solo cuenta las 3.
  - [ ] **EI8** Expediente: Fotos de evidencia justo bajo los datos (antes del carnet); tocar una foto → visor a pantalla completa, deslizar ← →, nombre, «Descargar / Compartir», «Reemplazar» (si puede gestionar).
  - [ ] **EI12** Inventario › Existencias de una bodega con >1000 artículos y el selector de artículos: aparecen todos.
- Qué NO se probó: todo en pantalla; iPhone; contrato SGC-170 (aún no existe en ningún repo: pase de lista usa respaldo al levantamiento y consultas directas; `coincide_por`/`bloquea` y la excepción de veto degradan al comportamiento anterior).
- Resultado: **EN CÓDIGO, build/tests verdes; pendiente de prueba humana en dev.**
- Fecha: 2026-12-14

## Resultado de la prueba en el teléfono (2026-12-14, Claude, Xiaomi vía ADB, APK dev 2.82.0, usuario `qa_admin`)
- [x] **EI3** Pase de lista (Personal › «Pase de lista»): obra por defecto = la que tiene carnets; contador «N / M»; «Escribir número» (`5`, `4`): «Es de esta obra» (datos correctos, «Marcar presente» → toast, outbox «Todo enviado», el contador queda 1/1 al reabrir) y «Registrado en otra obra» (carnet de otra obra). Hoja compacta con acciones visibles. **No probado:** escaneo con cámara real, modo avión, vetado, «No es la persona de la foto».
- [x] **EI4** foco de búsqueda: borde naranja + halo visibles al tocar (Proyectos, lista de personal).
- [x] **EI6/EI-lista** botón «Pase de lista» junto a Levantamiento; interruptor «Ver registros de prueba» visible para admin; búsqueda «Papolo» encuentra el registro.
- [x] **EI3b/EI8** Expediente: evidencia fotográfica antes del carnet; carnet sin banda azul y QR grande. (Las fotos de dev son un placeholder de 134 bytes → se ven vacías; no es un fallo.)
- Corregido durante la prueba: (1) el carnet de otra obra daba «No existe» por un embed ambiguo `personal_obra↔proyectos`; (2) la hoja de resultado ocupaba 3 pantallas (foto a todo el ancho). Pendiente menor: «Obra: —» cuando la obra del carnet escaneado no está en el directorio del usuario.
- **Sin probar en teléfono:** PDF del carnet, registro bloqueado por veto, «Entrega del carnet», visor de fotos, EI12.
- Nota de seguridad: durante la prueba la contraseña QA de dev (`QA_DEV_PASSWORD`) quedó visible en una captura de pantalla de la sesión → conviene rotarla.

**OK de Xaviel** 2026-12-14: aprueba pasar 2.82.0 a prod.
