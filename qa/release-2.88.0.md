# Release 2.88.0 — ronda EO (app)
- Equipo/dispositivo: pendiente.
- Versión de origen: **2.87.11** → **2.88.0** (CSD App y CSD Chat).
- Verificado en la máquina: build y 457 pruebas. Recorrido en navegador 390 px contra dev (30-dic): EO1, EO2, EO4, EO5 (con grabación web), EO7/EO10 y EO11 (solo «reanalizar») verificados tras tres correcciones. Sin probar: teléfono real, EO3, EO8, «retranscribir».

## Casillas
- [ ] EO0: actualización in-app 2.87.11 → 2.88.0.
- [ ] EO1: con un jefe con gente atrasada sale «Tu equipo»; editar el mensaje y «Recordarle».
- [ ] EO2 (requiere servidor): ficha de RRHH muestra «Ingreso»; Mi perfil muestra «Tu ingreso» y «Marcar como visto» sin señal.
- [ ] EO3: grabación en espera muestra «Procesando: se completa en unos minutos».
- [ ] EO4 (requiere servidor): 3 fotos sin señal → al reconectar, 3 fotos en la galería; «Quitar».
- [ ] EO4 sin servidor nuevo: las fotos quedan en la cola, sin error.
- [ ] EO5: **Android real** — grabar, bloquear 1 min, desbloquear con PIN → sigue en la grabación con el aviso; el audio no se corta.
- [ ] EO5: sin grabación, bloquear 1 min en Tareas → tras el PIN vuelve a Tareas.
- [ ] EO7/EO10 (requiere servidor): nombres en la transcripción, chips «lo dijo él» / «por confirmar», «Punto por punto».
- [ ] EO9: Reuniones (detalle, acta, grabar) sin controles sin estilo.
- [ ] EO11 (requiere servidor): «Volver a procesar…» en los dos modos; aviso con acta aprobada.

OK: 2026-12-30 APK de dev publicados y servidor EO en prod (aviso de la sesión SGC); publicación a prod autorizada por Xaviel («si, haz todo, pruebalo y envia a prod»), sin prueba en teléfono real.
