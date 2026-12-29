# Release 2.87.11 — Hotfix 28-dic: mantenimiento (RP-68, RP-71) y atrasos por chofer (RP-69)
- Equipo/dispositivo: (por llenar)
- Versión de origen: **2.87.9** → **2.87.11** (CSD App y CSD Chat).
- Verificado en la máquina: build y pruebas unitarias. **Sin prueba en teléfono. Vista pendiente de OK visual.**
- Requiere antes el servidor de PROMPT-180 (`en1`–`en3`) en el mismo entorno.

## Casillas
- [ ] Actualización 2.87.9 → 2.87.11 desde la app.
- [ ] Cerrar un preventivo sin km: no deja. Con km: muestra «Próximo mantenimiento: X km (faltan Y)».
- [ ] Máquina por horas (Manitou): pide horas y todo se lee en «h».
- [ ] Cerrar en modo avión y luego con señal: el km llega y la ficha se actualiza.
- [ ] «Próximo mantenimiento a los»: queda como objetivo del vehículo (no solo en notas) y la ficha lo usa.
- [ ] Intervalo 300 km: con 171 faltantes no avisa; con 100 sí.
- [ ] Mi equipo: tocar a un chofer, ver atrasadas y de hoy, «Recordarle» (una vez al día), «Escribirle».
- [ ] Mi equipo sin señal: mensaje claro, no lista vacía.

## Publicación en prod
OK: Xaviel autoriza publicar 2.87.11 en prod (2026-12-29), con «its ok, continue working».
Resultado de la prueba en teléfono: no quedó anotado; las casillas de arriba se dejan sin marcar.
