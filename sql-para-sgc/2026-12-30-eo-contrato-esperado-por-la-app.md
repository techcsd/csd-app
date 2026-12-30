# EO — contrato que usa CSD App 2.88.0 (no es SQL para aplicar)

Alineado el 30-dic con el **borrador sin commit** de `dev\SGC-eo` (`sql/2026-12-29-eo*.sql`, `reunion-procesar`).
Si algo de esto cambia antes de publicar, avisar para ajustar la app.

- `reunion_nota_foto_agregar(p_reunion_id, p_path)` con ruta `nota/<reunión>/…` (las tomadas sin señal se mueven antes) y `reunion_nota_foto_quitar(p_id)`; `reunion_detalle` → `notas[].fotos[]`.
- `rrhh_ingreso_detalle(p_empleado | null)` → `items[] {id,bloque,titulo,descripcion,estado,nota}`; `rrhh_ingreso_marcar(..., 'completado')`.
- `reunion_hablantes` (select) y `reunion_hablantes_guardar(p_reunion_id, p_asignaciones)`.
- `reunion_acuerdos.responsable_estado` (`lo_dijo`|`por_confirmar`|null) y `responsable_sugerido`; la app pone `responsable_estado = null` al cambiar el responsable (requiere `update` sobre la columna).
- `reunion-procesar {reunion_id, modo, terminos_extra?, confirmar_aprobada}` → `{en_espera}` o `{error, codigo}`.
- La app muestra «Volver a procesar…» y «¿Quién es quién?» según `reunion_puede_procesar(p_reunion_id)`.
- `analisis.puntos_por_bloque[] = {desde_seg, hasta_seg, puntos}`.
- Las fotos tomadas sin señal usan `storage.move` en el bucket `reuniones`: confirmar que la política lo permite al autor.

Orden para prod: primero migraciones, edge y web; después los APK (sin las RPC las fotos quedan en cola).
