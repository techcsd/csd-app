# Release 2.81.2 — ronda EH (PROMPT-169)
- Equipo/dispositivo: **Samsung Galaxy A20 (SM-A205U), Android 10, APK dev `com.constructorasd.csdapp.dev`** por ADB, probado por Claude (2026-12-09) con usuarios QA de dev (`qa-flota-elevado`, `qa-desarrollador`, `qa_admin`). Falta iPhone/PWA y la prueba humana de Xaviel.
- Versión de origen: **2.80.0** (= prod, build de e80ac4f) → **2.81.2**. La actualización 2.80.0 → 2.81.x se probó en un Samsung Galaxy A20 con adb install -r (arrancó, migró y mostró «Novedades»); la actualización in-app por descarga no se probó.
- Qué se probó (automático): `ng build` (con `prebuild` completo: tokens, tropos, i18n, pickers) sin errores; `ng test` 228/228 (incluye pruebas nuevas de agrupado Flota/Bajo mínimo y de «hay N en otro código»).
- Casillas por ID (todas **sin probar en dispositivo**):
  - [ ] **EH8** Resumen del día (usuario de Flota o Inventario, p. ej. Raykler): 4 contadores 2×2 (Urgentes, Para revisar, Nuevos hoy, Borradores); una tarjeta por grupo con cabecera + «N urgentes» + total; filas con punto de color, título, detalle y un botón; «Ver los N» despliega la lista; «Ir» solo aparece si hay destino. Bajo mínimo: una sola fila «RADIO BAOFENG — 12 almacenes».
  - [ ] **EH15** Resumen del día de Flota: ya no hay «Otros 16»; salen Combustible («3 echadas anormales»), Documentos del vehículo, Vehículos y uso («4 vehículos en uso sin señal GPS» con placas en el detalle, «4 inspecciones sin completar»).
  - [ ] **EH5** línea «Los agentes revisan en el servidor, aunque cierres la app.»; «Última revisión hace X» solo aparece para admin/Tecnología (la RPC `agentes_ultimas_corridas` es de ellos); para Raykler no se muestra nada (es lo esperado).
  - [ ] **EH4** «Preguntar a mis agentes» → Compa; pedirle algo que prepare un registro («prepara una requisición…») muestra la tarjeta «Preparé un borrador…» con «Revisar» → abre `/borrador/:id`.
  - [ ] **EH2** abrir un borrador `proponer_actualizacion_oc` / `proponer_alinear_oc_con_odoo` (se crean desde Claude Desktop con la edge `mcp` de dev): título correcto, líneas antes/después, botón «Confirmar y aplicar», sin «Editar antes de crear».
  - [ ] **EH6** Inventario › Existencias: línea «Última lectura de Odoo» (tras «Actualizar existencias» muestra la hora); un artículo en 0 con gemelo «(copia)» que sí tiene existencia muestra «hay N en <código>»; igual en el selector de artículos (salida/requisición) cuando hay mapa de existencias. Enviar una salida/conduce online llama a `odoo-stock-refrescar` antes de validar (ver en Network); sin red o sin la edge, se envía igual.
  - [ ] **EH7a** Soporte y ayuda › «Mis reportes»: lista los reportes propios; en uno **abierto y sin tomar** aparece «Editar» (título + descripción) y guarda con `reporte_usuario_editar`; uno tomado o resuelto no tiene «Editar». Admin › Reportes muestra «Duplicado de «…»» en un duplicado (el 0a60ae49 de Raykler).
  - [ ] **EH10** Tecnología › Cotizaciones › Subir: al elegir el PDF aparece el bloque «La IA está leyendo «archivo»» con segundos y barra, los campos están bloqueados, «Cancelar y llenar a mano» los libera; a los 40 s sin respuesta pasa solo a «llénalo a mano».
  - [ ] **EH11** mismo flujo: el proveedor es un `<select>` con «Otro proveedor (no está en la lista)…»; si la IA lee un nombre sin coincidencia sale la pregunta de tres opciones («Crear en la web» / «Elegir otro de la lista» / «Escribir un nombre libre») y «Guardar» no avanza hasta elegir una.
- Qué NO se probó: todo lo anterior en pantalla; iPhone; PWA en `app-dev.`; actualización in-app desde 2.80.0; Odoo en vivo desde la app; PROD.
- Resultado: **EN CÓDIGO, build/tests verdes; pendiente de prueba humana en dev.**
- Fecha: 2026-12-09

## Resultado de la prueba en el teléfono (2026-12-09, Claude, A20)
- [x] **EH8/EH15** Resumen del día (qa-flota-elevado): contadores 28/45/0/0 (suman los 73 hallazgos), tarjetas por grupo, «Ver los N» despliega, «Ir» solo con destino. Flota: ya no hay «Otros»; sale **Combustible** y **Documentos del vehículo** («15 seguros vencidos» con «L540986, L455498, L453980 y 12 más»). Pendiente de ver en dev: «Vehículos y uso» y Bajo mínimo agrupado (no había esos hallazgos hoy; cubiertos por pruebas unitarias).
- [x] **EH5** línea «Los agentes revisan en el servidor…» visible. «Última revisión» no sale para usuarios sin Tecnología (esperado).
- [x] **EH6** Existencias: tras «Actualizar existencias» muestra «Última lectura de Odoo: 10:43 a. m.» (Odoo dev respondió). «hay N en otro código» no se vio (no hay gemelos con stock en el almacén probado).
- [x] **EH10** al elegir el PDF sale el bloque «La IA está leyendo «cot-eh.pdf»» con segundos y barra; campos bloqueados; «Guardar» desactivado. La IA terminó en ~15 s.
- [x] **EH11** con un proveedor que no existe («Nuevo Proveedor QA SRL») aparece la pregunta de 3 opciones; «Guardar» sin resolver da «Elige qué hacer con el proveedor que leyó la IA.»; «Escribir un nombre libre» muestra select «Otro proveedor…» + campo + «Proveedor sin registrar»; guarda y aparece en la lista (RD$ 23,128).
- [x] **EH7a** Mis reportes: vacío → creé un reporte → aparece «Abierto» con «Editar» → guardar llama a `reporte_usuario_editar` y queda «· editado». «Duplicado de …» en admin: no probado.
- [~] **EH2** borrador `proponer_actualizacion_oc` (creado en dev con `claude_borrador_crear`): la pantalla muestra título «Cambio en una orden de compra», «¿Lo aplicamos?» y «Confirmar y aplicar» sin «Editar antes de crear». **«Confirmar y aplicar» falla con «Herramienta no reconocida.»**: la edge `claude-borrador` de dev no conoce las herramientas EH2 (su última versión desplegada es anterior a la ronda; SGC solo desplegó `mcp`/`assistant`/`odoo-api`). **Hay que redesplegar `claude-borrador` (dev y prod) o confirmar una OC desde Claude Desktop fallará en prod.** Tampoco trajo líneas de detalle (misma causa).
- [~] **EH4** «Preguntar a mis agentes» → Compa responde y abre su hoja «Crear tarea» (camino existente de propuestas). La tarjeta «Revisar» (enlace `/borrador/<id>`) no se ejerció: la edge `assistant` usó el camino de la hoja.
- Hallazgos: (1) en la hoja flotante de Compa un mensaje se vio en una columna de 1 carácter de ancho durante la transición (no es de esta ronda; en página completa se ve bien). (2) El texto «Este tipo de borrador no se puede mostrar aquí…» salía aunque hubiera resumen: corregido en 2.81.1.
- Resultado: **EN DEV (2.81.1), probado por Claude en Android; pendiente de OK de Xaviel y de redesplegar `claude-borrador` en SGC.**

## Cierre 2.81.2 (2026-12-09)
- Redesplegada la edge claude-borrador en dev (v48): «Confirmar y aplicar» de un cambio de OC responde «Listo. Quedó registrado en el SGC.» en el A20.
- Probado también: «Duplicado de …» en Administración › Reportes; arranque sin conexión (home y PIN OK). ng test 235/235.
- Resultado: **OK** — probado en Android por Claude.
- Fecha: 2026-12-09

**OK de Xaviel** (2026-12-09): «ok envia todo a prod, i give u my ok and my --yes. do all the stuff» — autoriza llevar la 2.81.2 a prod y redesplegar la edge claude-borrador en prod.
