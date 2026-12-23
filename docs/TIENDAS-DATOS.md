# CSD App — Formularios de datos de tienda (CI12)

Respuestas listas para **Seguridad de datos (Google Play)** y **Privacidad de la app (Apple)**. Fuente: inventario de datos y terceros (CONTEXTO-42 §CI2 / `DATOS-Y-TERCEROS.md` del padre). Si una función nueva recoge un dato nuevo o usa un tercero nuevo, **actualiza este documento y la política** (regla CI13).

## Inventario (base de las respuestas)
| Dato | Para qué | ¿Vinculado al usuario? | Tercero que lo procesa |
|---|---|---|---|
| Nombre, correo, teléfono, **cédula**, cargo, rol | Cuenta y operación | Sí | Supabase |
| **Ubicación precisa** (también en segundo plano, choferes que comparten) | Seguimiento de flota y rutas | Sí | Supabase |
| Fotos, firmas, PDFs | Evidencias de obra/inventario/flota | Sí | Supabase |
| **Audio** (notas de voz) | Incidentes/notas; transcripción | Sí | Supabase + Groq/OpenAI (si hay consentimiento IA) |
| ID de dispositivo, token de push, plataforma, versión | Notificaciones, soporte | Sí | Supabase, Google (FCM) |
| Registros de errores/diagnóstico | Soporte técnico | Sí | Supabase |
| Texto/dictado enviado al asistente, foto del recibo | Asistente IA / lectura de recibo (con consentimiento) | Sí | Anthropic, Groq/OpenAI |
| Foto de documento de identidad + foto de la persona con el documento (registro rápido de personal); foto de documento de vehículo (seguro/matrícula/marbete) | Lectura con IA para precargar el formulario (con consentimiento); **no se guarda la transcripción**, solo los campos del registro | Sí | Anthropic |
| Biometría | Desbloqueo | **No sale del teléfono** | — (local) |
| **(DM, 11-nov-2026)** Texto que la persona escribe para crear una "skill" de Claude (qué hace/cuándo usarla/pasos/ejemplo) | Guardar/descargar/compartir atajos de trabajo con Claude, por rol | Sí (owner_id) | Supabase (bucket privado `claude-skills`); el servidor escanea el texto buscando secretos antes de guardarlo |
| **(DM, 11-nov-2026)** Respuestas de texto libre a la encuesta de uso de Claude (opcional) | Auditoría interna de adopción de IA | Sí (una por persona, editable) | Supabase |

| **(DX, 23-nov-2026)** Mensajes entre empleados con adjuntos (imágenes, audio, PDF, Word, Excel, CSV, stickers) | Mensajería interna de trabajo | Sí | Supabase (buckets privados `sgc-mensajes`, `sgc-stickers`) |
| **(DX, 23-nov-2026)** Reportes de problemas/sugerencias con fotos y **documentos** (PDF, Word, Excel, CSV, TXT; ≤10 MB, ≤5) | Soporte técnico | Sí | Supabase (bucket privado `reportes`); la IA de resumen (Anthropic) lee texto, fotos y PDF del reporte |
| **(DX, 23-nov-2026)** **Escaneos de QR** de documentos (quién escaneó qué documento y cuándo; el QR NO lleva datos personales) | Llevar a la pantalla correcta y auditar | Sí | Supabase (`doc_qr_escaneos`). El **escáner en el teléfono** usa el módulo de código de barras de **Google ML Kit / Play services**: la imagen se procesa **en el dispositivo**, no se envía ni se guarda |
| **(EI, 14-dic-2026)** **Pase de lista con carnet** (quién marcó presente a qué persona de obra y cuándo; foto en miniatura del registro y lista de la obra guardadas en el dispositivo para uso sin señal) | Confirmar que el personal de la obra es el registrado; auditoría | Sí | Supabase (marcas del levantamiento / `personal_obra_pase_lista_*`). Sin tercero nuevo; la lectura del QR es local (ML Kit) |
| **(EF5, 4-dic-2026)** **Cantidad y talla** de la dotación entregada a un empleado (p. ej. camisa M, botas 42). Dato del empleado ya existente en RRHH; no es dato sensible ni de contacto | Controlar la entrega de dotación | No (talla opcional) | Supabase (`empleado_asignaciones`, vía `dotacion_registrar_entrega`). Sin tercero nuevo. **Revisar** `DATOS-Y-TERCEROS.md` del padre y los formularios de Seguridad de datos / Privacidad |
| **(EM10, 22-dic-2026)** **Personas externas del cliente de alquiler** (nombre, teléfono y correo —o el correo generado `<teléfono>@externo.constructorasd.com`— de quien reporta las horas de una máquina alquilada; cuenta con rol `alquiler_externo`, solo ve sus contratos) + **reporte diario de la máquina** (horario, horómetro, qué hizo, galones) + **foto del talonario de orden de trabajo** firmado por el supervisor del cliente (puede incluir su firma/nombre manuscrito). La persona externa **no comparte ubicación**, no se rastrea y no usa PIN | Operación y cobro del alquiler de maquinaria | Sí | Supabase (bucket privado `alquiler`, acceso por contrato). Si graba su voz para contar qué hizo y aceptó el consentimiento de IA: Groq/OpenAI (transcripción, igual que las notas de voz) |
| **(DX, 23-nov-2026)** Estado de GPS del chofer (encendido/apagado/permiso, "sin señal") y su causa | Soporte y seguridad del chofer | Sí | Supabase |
| **(DX, 23-nov-2026)** Datos contables de conduces/entradas (cantidades, artículos, obra; nombre del chofer en el conduce) sincronizados al ERP contable | Registro contable de la empresa (lo hace el servidor, no el teléfono) | Sí (indirecto) | **Odoo** (instancia alojada de la empresa, proveedor de hosting Cloudpepper) |

**Terceros (procesadores):** Supabase (BD/archivos), Vercel (hosting web), Google (FCM, Maps Platform), Anthropic (Compa, leer-recibo, lector de documentos de personal y de flota — ronda DB), Groq/OpenAI (transcripción), Open-Meteo (clima), OpenStreetMap (mapas), **Google ML Kit / Play services (escáner de QR, procesamiento local en el dispositivo — DX)**, **Odoo/Cloudpepper (ERP contable de la empresa, lado servidor — DX)**.
**No hay** rastreo publicitario. Datos cifrados en tránsito (HTTPS). Se puede **pedir eliminación** de la cuenta.

---

## Google Play — Seguridad de datos
- **¿Recopila o comparte datos?** Sí, recopila. **Comparte con terceros** = sí (procesadores que prestan el servicio; no para publicidad).
- **¿Cifrado en tránsito?** Sí.
- **¿Se puede solicitar la eliminación de datos?** Sí (desde la app: Perfil › Privacidad; y web: `/politicas/eliminar-cuenta`).
- **Tipos de datos (todos "recopilados", vinculados al usuario, para "Funcionalidad de la app"; ninguno para publicidad/marketing):**
  - **Ubicación** → Ubicación precisa (sí; en segundo plano).
  - **Información personal** → Nombre, Correo, Teléfono, **Otros (cédula)**.
  - **Fotos y videos** → Fotos.
  - **Archivos y documentos** → PDFs/firmas, skills de Claude (texto/`.md`) creadas por la persona, **adjuntos de mensajes y de reportes (Word/Excel/PDF/CSV/TXT) — DX**.
  - **Audio** → Grabaciones de voz.
  - **ID del dispositivo u otros** → ID de dispositivo, token de notificaciones.
  - **Registros de la app** → Diagnóstico/errores (opcional, "Análisis/Funcionalidad").
- **Herramienta de monitoreo (`IsMonitoringTool`):** con CI5 el rastreo está ligado a la jornada, lo marca el propio chofer y es visible (notificación persistente) → es una app de empresa, no software espía oculto. Si Play lo pregunta: es seguimiento **laboral con conocimiento del empleado**.

## Google Play — otros formularios
- **Clasificación IARC:** sin contenido sensible → la más baja que permita el cuestionario. **Hay comunicación entre usuarios** (mensajería interna entre empleados) → decláralo.
- **Público objetivo:** **18+** (app laboral; no dirigida a menores).
- **Anuncios:** No. **Compras dentro de la app:** No. **Funciones financieras:** Ninguna. **App de noticias:** No.
- **Permiso de ubicación en segundo plano:** justificación + **video ≤30 s** (guion en `TIENDAS-REVISION.md`). Servicio en primer plano tipo **`location`**, iniciado por acción del usuario (elegir estado de jornada), con notificación persistente.

---

## Apple — Privacidad de la app (etiquetas)
Todas **"vinculadas al usuario"** y para **"Funcionalidad de la app"**. **Sin rastreo** (`NSPrivacyTracking=false`; no App Tracking Transparency).
- **Ubicación** → Ubicación precisa.
- **Información de contacto** → Nombre, Correo, Teléfono.
- **Otros datos** → **Cédula** (documento de identidad).
- **Fotos o videos.**
- **Audio** → Grabaciones de voz.
- **Identificadores** → ID de dispositivo, token de notificaciones.
- **Diagnóstico** → Datos de rendimiento/fallos.
- **Datos de uso:** mínimo (navegación interna para soporte) — opcional.

## Apple — cuestionario de edad + otros
- **Clasificación por edad:** sin contenido objetable → la más baja que permita el cuestionario (típicamente **4+**/**17+** solo si marcas algo; marca todo "Ninguno/Nunca"). App laboral.
- **Mensajería entre usuarios:** sí (empleados).
- **Encryption (`ITSAppUsesNonExemptEncryption`):** **NO** (solo HTTPS estándar).
- **Account deletion:** sí, dentro de la app (Perfil › Privacidad) + web `/politicas/eliminar-cuenta`.
- **Login:** cuentas creadas por la empresa, no hay registro propio → **no** requiere "Iniciar sesión con Apple".

---

## Revisión contra la 2.72.0 (DX, 23-nov-2026) — qué cambió respecto a la 2.44.0
Releído contra el código 2.71.x/2.72.0. Lo que **antes no se declaraba** o cambió:
1. **Adjuntos en mensajes y reportes** (documentos Office/PDF/CSV/TXT, audio, stickers) → ya cubierto por «Archivos y documentos»; añadido arriba.
2. **Escáner de QR** (nuevo, 2.72.0): **Cámara** (permiso `CAMERA`, ya declarado) + módulo **Google ML Kit** (procesamiento local; en Play: *no se recopila* ninguna imagen). Los **escaneos** (usuario + documento + hora) sí se guardan en el servidor.
3. **Odoo** como destino de datos contables (lado servidor) → declarado como procesador de la empresa; **no** es un SDK dentro de la app.
4. **Compa/IA (Anthropic):** además de texto, foto de recibo y documentos de identidad/vehículo, ahora puede recibir **PDF** de reportes (resumen para Tecnología) → sigue bajo consentimiento y solo en servidor.
5. **GPS en segundo plano:** sin cambios de datos; se registra además la **causa** de un fallo de captura («sin señal», «GPS apagado en el teléfono», rechazo del servidor).
6. **Reportes de errores (Vigía):** texto técnico sanitizado + versión + dispositivo; sin contenido de mensajes.
7. **Notificaciones push (Firebase/FCM)**, **idioma (es/en/ht)** y **modo práctica**: sin datos nuevos (el idioma es una preferencia de cuenta).
**Para Xaviel (regla CI13):** actualizar `DATOS-Y-TERCEROS.md` del padre y la política de privacidad pública con los puntos 2 y 3, y volver a revisar el formulario de Seguridad de datos de Play y las etiquetas de Apple antes de enviarlos.

---

## Revisión contra la 2.83.0 (EJ, 16-dic-2026) — datos NUEVOS (regla CI13)
Datos y permisos que esta versión añade y que **no estaban declarados**:
1. **Audio de reuniones presenciales** (EJ4). La app graba el **micrófono** en trozos de 5 min (m4a) mientras dura la reunión, con un **servicio en primer plano** de tipo micrófono (Android: permisos `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MICROPHONE`, ya existía `RECORD_AUDIO`). El audio se guarda en el teléfono hasta subirlo al bucket privado `reuniones-audio` del SGC; se transcribe con **Groq** y se resume con **Anthropic**, **en el servidor** (el audio se envía a Groq para transcribirlo). **Retención del audio crudo: 90 días**; transcripción y acta se quedan. Solo lo ven participantes, organizador y quien tiene el módulo con alcance. Antes de grabar la persona confirma que **avisó a los presentes** y queda registrada la hora (Ley 172-13).
   - **Play — Seguridad de datos:** *Audio* → recopilado (grabaciones de voz), **compartido con procesadores** (transcripción/IA), **no** es opcional para la función, cifrado en tránsito; eliminable (90 días). **Declaración de «Foreground service types»:** `microphone` (grabación de reuniones iniciada por el usuario, con notificación persistente).
   - **Apple — Privacidad:** *Datos de audio* → vinculado a la identidad, finalidad «funcionalidad de la app». En iOS (PWA/Capacitor) graba con MediaRecorder en primer plano (sin servicio de fondo).
2. **Fecha de nacimiento del personal de obra** (EJ6, opcional): se pide en el registro/expediente (o la lee la IA de la cédula) y se usa **solo** para la póliza de seguro. Es dato de **terceros** (personal de obra), no de la persona usuaria de la app. → *Información personal*: fecha de nacimiento, vinculada a la identidad; finalidad: gestión de seguros.
3. **Documentos legales del personal** (contrato por obra, descargos, renuncia) y **copia firmada** (foto/PDF): se generan en el teléfono desde la plantilla Word y se suben al expediente (bucket privado `personal-obra`). → *Archivos y documentos* (ya declarado), nuevos tipos.
4. **Solicitudes de aseguramiento** (póliza): estado, póliza, aseguradora y vencimiento; sin datos nuevos del usuario de la app.
5. **Etiqueta 2×1:** el QR lleva **solo el número de carnet**; no añade datos.
**Sin terceros nuevos:** la transcripción/IA corre en el servidor del SGC con los procesadores ya declarados (Anthropic y el proveedor de voz-a-texto configurado en `STT_PROVIDER`).
**Para Xaviel (regla CI13):** revisar `DATOS-Y-TERCEROS.md` del padre (§ «Ronda EJ»), la **política de privacidad pública** (grabación de reuniones, fecha de nacimiento del personal, retención de 90 días del audio) y los formularios de **Play (Seguridad de datos + declaración del servicio en primer plano de micrófono)** y **Apple (etiquetas de privacidad)** antes de enviar la 2.83.0 a las tiendas.


## Revisión contra la 2.84.0 (EK, 18-dic-2026) — datos NUEVOS y segunda app (regla CI13)
1. **Recordatorios personales** (Mi agente): texto libre que la persona escribe o dicta («Recuérdame…»), fecha/hora y repetición. Se guardan en el servidor (SGC) y una copia local (IndexedDB) para la notificación del teléfono. El **audio dictado** se transcribe con la función de voz-a-texto ya declarada (Groq) y **no se guarda**. → *Contenido generado por el usuario*: vinculado a la identidad, finalidad «funcionalidad de la app», eliminable por la persona.
2. **Entregas y actividad para el agente** (servidor): el SGC registra «hechos» de actividad (bitácora enviada, tarea completada, documento subido…) por persona para recordarle lo que debe entregar y responder a otros agentes **solo con lo que quien pregunta ya podría ver**. Retención 180 días. «Ya lo entregué» puede adjuntar una foto/archivo (bucket privado `sgc-agente`).
3. **Calendario de Google (caché):** la app muestra un **espejo de solo lectura** del Google Calendar de la cuenta de empresa (`@constructorasd.com`), traído por el servidor del SGC con una cuenta de servicio; la app guarda una copia en el teléfono (IndexedDB) para verlo sin conexión. Los eventos privados llegan solo como «Ocupado». No se escribe nada en Google. → *Calendario* (datos de la cuenta de trabajo), finalidad «funcionalidad de la app».
4. **Segunda app: «CSD Chat»** (`com.constructorasd.csdchat`, también PWA en `chat.sgcconstructorasd.com`): **mismos datos y mismo backend** que los Mensajes de CSD App (mensajes, adjuntos, notas de voz, presencia, token de notificaciones). **Declaración propia en Play** (Seguridad de datos): información personal (nombre), mensajes y archivos, audio (notas de voz), identificadores de dispositivo (token FCM); **sin** ubicación ni micrófono en segundo plano (CSD Chat no rastrea GPS ni graba reuniones). Cifrado en tránsito; eliminable con la cuenta.
5. **Preferencia «Avisos de mensajes en»** (CSD Chat / CSD App / ambas) y `producto` del token de notificaciones: no son datos nuevos de la persona.
**Terceros nuevos: ninguno** (Google Calendar entra por el servidor del SGC; Groq/Anthropic ya declarados).
**Para Xaviel (CI13):** revisar `DATOS-Y-TERCEROS.md` del padre (§ Ronda EK), la **política de privacidad** (recordatorios, hechos de actividad 180 días, calendario de Google) y crear la **ficha de CSD Chat en Play** con su propio formulario de Seguridad de datos; la PWA de iPhone no necesita ficha.

---

## Revisión contra la 2.85.0 (EL2, 18-dic-2026) — Reportar con nota de voz (regla CI13)
Dato que esta versión añade y que **no estaba declarado como uso**:
1. **Nota de voz en un reporte** (Reportar → «Toca y cuéntalo con tu voz», máx. 3 min). El audio (webm/m4a) se sube al bucket privado `reportes` (`<usuario>/<reporte>/voz-<uuid>.<ext>`) y se registra en `audio_notas` (`entidad_tipo='reporte_usuario'`). Con señal y **consentimiento de IA** (`ia`) se transcribe (`transcribe-now`, proveedor Groq) y el **texto** pasa a Anthropic (Haiku, edge `reporte-desde-voz`) para llenar tipo/asunto/descripción y un resumen. Sin consentimiento el audio se envía igual **sin transcribir**. Sin señal el audio entra al outbox y el servidor lo transcribe después (solo si hay consentimiento).
   - **Retención:** el audio se borra a los **90 días** de resuelto/descartado el reporte (job de SGC por la Storage API); la transcripción y el resumen se quedan en el reporte.
   - **Play — Seguridad de datos:** *Audio* (grabaciones de voz) → ya declarado; añadir finalidad «soporte/reportes». **Apple — Privacidad:** *Datos de audio* → ya declarado.
**Terceros:** ninguno nuevo. **Groq** (voz→texto) y **Anthropic** (texto) ya estaban declarados para Compa y reuniones; esta función los usa también para reportes.
**Para Xaviel (regla CI13):** reflejar este uso (audio de reportes, 90 días) en `DATOS-Y-TERCEROS.md` del padre, en la política pública y en los formularios de Play/Apple antes de publicar en tienda.

---

## Revisión contra la 2.87.x (EM, 21-23-dic-2026) — datos NUEVOS (regla CI13)
> **Nota para Xaviel:** esta revisión la dejó Claude en el repo. **No puedo enviar ni editar** `DATOS-Y-TERCEROS.md` del padre, la política de privacidad pública ni los formularios de Play Console (Seguridad de datos) / App Store (Privacidad de la app): los revisas y envías tú antes de publicar en tienda.

1. **Foto del horómetro** (alquiler de maquinaria, 2.87.1): la persona toma una foto del contador de horas de la máquina alquilada (al iniciar, pausar, reanudar o terminar el día, y con el combustible). Se sube al bucket privado `alquiler` (ruta `<contrato>/<fecha>/horometro-…`, acceso por contrato) con el outbox. → *Fotos*, vinculada al usuario, finalidad «funcionalidad de la app».
2. **Foto del conduce de alquiler** (combustible de la máquina, opcional): foto del conduce/recibo del combustible, mismo bucket `alquiler`. Puede mostrar nombres, firmas o montos del cliente o proveedor. → *Fotos*.
3. **Lectura del horómetro por IA** (edge `alquiler-leer-horometro`): con señal, la app envía la foto del horómetro (base64) a la función del SGC, que la lee con un **proveedor de IA** y devuelve solo el número y una confianza; no se guarda ninguna transcripción. La persona confirma el número antes de enviar; sin señal o si falla, lo escribe a mano. **Exención de consentimiento de IA:** a diferencia de las demás lecturas con IA (recibo, documentos de personal/flota, voz), esta llamada **no pide el consentimiento `ia`** (no hay compuerta en `alquiler.service.ts` ni en las pantallas de alquiler), porque el usuario externo del cliente de alquiler (rol `alquiler_externo`) no pasa por la pantalla de consentimientos y la foto es de un contador de máquina (no de personas ni documentos). Hay que reflejar esa excepción en la política y confirmar con el padre qué proveedor concreto usa la edge (Anthropic ya está declarado; si fuera otro, declararlo como tercero nuevo).
4. **Lecturas de horas de uso** (`alquiler_lectura` / `alquiler_lecturas_de`): horómetro leído y confirmado, el valor propuesto por la IA y su confianza, momento (inicio / pausa / reanudación / fin), fecha y hora de captura. El servidor calcula las horas trabajadas y actualiza el horómetro de la máquina en Flota. → *Actividad en la app*, vinculado al usuario.
5. **Reporte diario de alquiler y confirmación del supervisor del cliente** (EM10, ya declarado el 22-dic): sin cambio; se suman la foto del horómetro (punto 1) y el combustible con fotos (punto 2).
6. **Chat, calendario y otros (EM2/EM3/EM7/EM8/EM9/EM11):** PIN opcional de CSD Chat (preferencia guardada en el dispositivo), bandeja/hilo, filtros y «No leídos» son solo presentación; el calendario muestra los mismos eventos de Google ya declarados en la 2.84.0 («Vence …», avisos); Mi agente, transferencias de conduce, tickets RP y el cierre «en su momento» operan sobre datos de empresa existentes (el cierre guarda la fecha real de entrega y el motivo, mínimo 10 letras, en el historial del conduce). Sin dato personal nuevo.
**Terceros nuevos:** ninguno confirmado (el proveedor de IA de `alquiler-leer-horometro` se confirma con el padre; ver punto 3).
**Para Xaviel (regla CI13):** revisar `DATOS-Y-TERCEROS.md` del padre (ronda EM), la **política de privacidad** (fotos de horómetro y de conduce de alquiler, lectura con IA sin consentimiento para externos, lecturas de horas de uso) y los formularios de **Play (Seguridad de datos: Fotos, Actividad de la app)** y **Apple (Privacidad de la app: Contenido del usuario › Fotos, Uso del producto)** antes de enviar la 2.87.x a las tiendas.

---

## Revisión contra el hotfix 2.87.5 (chat) — presencia efímera (regla CI13)
1. **Presencia «en línea» y «escribiendo…»** (CSD Chat y Mensajes de CSD App): se usa **Supabase Realtime Presence/Broadcast** en un canal efímero por conversación (`chat:presencia:<conversación>`). Se publica solo el id de usuario, el nombre y la acción (escribiendo / grabando / buscando sticker) **mientras el hilo está abierto**; al salir se retira (`untrack`). **No se guarda en ninguna base de datos ni se registra**: es estado efímero en memoria del servidor de Realtime. Sin red no pasa nada (se degrada en silencio). → *Sin dato nuevo almacenado*; ya cubierto por «presencia» en la declaración de CSD Chat (punto 4 de la ronda EK).
2. **Borrar, reenviar y obra de una conversación:** operan sobre mensajes y conversaciones ya existentes (borrado suave, etiqueta «Reenviado», `proyecto_id` de la conversación). Sin dato personal nuevo y sin terceros nuevos.
