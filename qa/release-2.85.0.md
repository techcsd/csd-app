# Release 2.85.0 — Reportar con nota de voz (EL2) + transferencia sin vehículo (EL-H1)
- Equipo/dispositivo: **pendiente** (Samsung de Xaviel / iPhone de Raykler).
- Versión de origen: **2.84.4** (= prod). La actualización in-app 2.84.4 → 2.85.0 se prueba desde esa versión.
- Qué se probó: **nada en teléfono todavía.** En la sesión: `npm run build` y `ng test` verdes (specs de `reporte-voz.util` y `transferencia.util`).
- Resultado: **PENDIENTE** (todas las casillas abiertas).
- Fecha: pendiente

## Requisito previo (bloqueante): backend de SGC (PROMPT-176 F4/F6) en el entorno donde se prueba
La app 2.85.0 funciona sin él (degrada), pero **la voz no se llena ni se escucha** hasta que SGC aplique `el2` (`crear_reporte_app` con `p_audio_path`, `audio_notas` con `reporte_usuario`, columnas `voz_*`) + edge `reporte-desde-voz`, y `el4` (transferencia). Al 21-dic **ninguno estaba en `dev` ni `main` de SGC**.

## Casillas en teléfono
### Reporte por voz (EL2)
- [ ] Con señal + consentimiento de IA: grabar 20 s → «Entendiendo tu nota…» → se llenan tipo/título/descripción + «Esto entendimos»; editar un campo; enviar. En «Mis reportes» sale «Nota de voz», el resumen y «Escuchar mi nota» reproduce.
- [ ] Tope: grabar sin parar → a los 3:00 se detiene solo y conserva la nota.
- [ ] «Grabar de nuevo» descarta la nota y los campos que llenó la IA no pisan lo ya escrito por la persona.
- [ ] **Sin señal (modo avión):** grabar → aviso «Se llenará solo…» → enviar sin escribir (sale como «Reporte por voz») → quitar modo avión → el reporte llega y, tras unos minutos, aparece lleno en Admin › Reportes con la nota reproducible.
- [ ] **Sin consentimiento de IA:** grabar → aviso «la escuchamos nosotros» → enviar → en Admin sale «Sin transcripción (sin consentimiento de IA)» con el audio.
- [ ] Servidor sin `el2` aplicado (dev antes de SGC): el reporte de texto SIGUE llegando (escalera de RPC).
- [ ] Reporte solo de texto (sin voz) se comporta igual que en 2.84.4.
### Transferencia de conduce (EL-H1)
- [ ] Chofer **sin** vehículo en uso acepta una transferencia: aparece «Elige el vehículo con el que vas a llevarlo»; elige uno; acepta → la ruta queda con ese vehículo.
- [ ] Chofer **con** vehículo en uso: no ve el selector y acepta como siempre.
- [ ] Si SGC responde `sin_vehiculo`, el outbox muestra «Elige el vehículo con el que vas a llevarlo.» (no el error de base de datos).
### Combustible (EL3.1)
- [ ] Registrar combustible tras el hotfix de SGC (la app no manda `p_km_forzar`; debe seguir funcionando con la función de 26 argumentos).
### Vigía (EL3.2)
- [ ] Una pantalla de rescate al arrancar llega a Errores con `causa: rescate_<tipo>`.
