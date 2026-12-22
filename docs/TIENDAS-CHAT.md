# CSD Chat — Ficha y formularios de tienda (Google Play)

Respuestas listas para copiar en Play Console para **CSD Chat** (`com.constructorasd.csdchat`). Es una app aparte de CSD App: solo **mensajería interna + Mi agente**, sin rastreo GPS ni grabación de reuniones. Mismo backend (SGC), mismos usuarios. Regla CI13: si CSD Chat recoge un dato nuevo o usa un tercero nuevo, se actualiza este documento y `TIENDAS-DATOS.md`.

**Antes de subir:** el AAB debe salir de una versión que traiga el overlay `android/app/src/chat/AndroidManifest.xml` (quita ubicación, servicio de ubicación y de micrófono, `FOREGROUND_SERVICE`). Verifica con el resumen de permisos que imprime `npm run aab -- --env prod --producto chat`: **no** debe aparecer `ACCESS_*_LOCATION`, `FOREGROUND_SERVICE*` ni `REQUEST_INSTALL_PACKAGES`.

## Ficha
- **Nombre (≤30):** `CSD Chat – Constructora SD`
- **Descripción corta (≤80):** `Mensajes internos y tu agente personal para el equipo de Constructora SD.`
- **Descripción larga:**
```
CSD Chat es la app de mensajería del personal de Constructora SD. Es una herramienta
interna: las cuentas las crea la administración (no hay registro público).

• Chats y grupos del equipo, con fotos, documentos y notas de voz.
• Personas: busca a un compañero y abre la conversación.
• Mi agente: tu asistente personal te recuerda lo que tienes pendiente, avisa de lo que
  vence y te manda tus reportes. Los recordatorios suenan aunque no haya señal.
• Notificaciones para que no se te pase un mensaje.
• Español, inglés y kreyòl ayisyen.

Usa las mismas credenciales que CSD App y el SGC.

Privacidad: https://sgcconstructorasd.com/politicas/privacidad
Soporte: https://sgcconstructorasd.com/politicas/soporte
```
- **Categoría:** Negocios (o Comunicación). **Etiquetas:** mensajería de empresa.
- **Correo/web de contacto:** el mismo de CSD App.
- **Política de privacidad:** `https://sgcconstructorasd.com/politicas/privacidad`
- **Eliminación de cuenta (URL):** `https://sgcconstructorasd.com/politicas/eliminar-cuenta`
- **Gráficos:** ícono 512 (burbuja naranja sobre navy, `src/chat/res`), gráfico destacado 1024×500 y capturas de teléfono (Chats, Grupos, Personas, Mi agente) — por generar desde la app instalada.

## Acceso a la app (App access)
La app requiere inicio de sesión. Marca «Parte o toda la app está restringida» y entrega a los revisores un **usuario de prueba** con contraseña (créalo en el SGC; no lo guardes en el repo). Indica: «Cuentas creadas por la empresa; no hay registro público».

## Seguridad de datos
- **¿Recopila o comparte datos?** Sí recopila. **Comparte con terceros** = sí, solo procesadores que prestan el servicio (no publicidad).
- **¿Cifrado en tránsito?** Sí (HTTPS).
- **¿Se puede solicitar la eliminación?** Sí (en la app: Ajustes de CSD Chat / Perfil de CSD App › Privacidad; web: `/politicas/eliminar-cuenta`).
- **Tipos de datos** (todos «recopilados», **vinculados al usuario**, finalidad **Funcionalidad de la app**; ninguno para publicidad):
  - **Información personal:** nombre, correo.
  - **Mensajes:** otros mensajes dentro de la app (chats y grupos).
  - **Fotos y videos:** fotos enviadas en el chat.
  - **Archivos y documentos:** adjuntos (PDF, Word, Excel, CSV, TXT) y stickers.
  - **Audio:** notas de voz (los reenvía a transcripción solo con consentimiento de IA).
  - **ID del dispositivo u otros:** token de notificaciones (FCM), producto/plataforma.
  - **Registros de la app:** diagnóstico y errores (soporte).
  - **Contenido de la persona:** recordatorios de Mi agente (texto y hora).
- **No recopila:** ubicación, contactos, calendario del teléfono, SMS, historial de navegación, datos financieros, salud.
- **Herramienta de monitoreo:** No (no hay rastreo).

## Permisos y declaraciones
- **Permisos de riesgo declarados por la app (tras el overlay):** `CAMERA`, `RECORD_AUDIO` (notas de voz), `POST_NOTIFICATIONS`. **Sin** ubicación, **sin** servicios en primer plano → **no** hay formulario de ubicación en segundo plano ni de «Foreground service types».
- **Alarmas exactas (`SCHEDULE_EXACT_ALARM`):** para que los recordatorios de Mi agente suenen a su hora con la app cerrada. Si Play lo pregunta: función central = recordatorios/alarmas del usuario.
- **Clasificación de contenido (IARC):** sin contenido sensible; **hay comunicación entre usuarios** (mensajería interna) → decláralo. Resultado típico: apto para todos / 3+ con interacción de usuarios.
- **Público objetivo:** **18+** (herramienta laboral; no dirigida a menores).
- **Anuncios:** No. **Compras dentro de la app:** No. **Funciones financieras:** Ninguna. **App de noticias / COVID / gobierno:** No. **Salud:** No.
- **Canal Play:** el AAB es del canal `play` (sin `REQUEST_INSTALL_PACKAGES`; se actualiza por Play In-App Updates).

## Notas de la versión (texto)
```
Primera versión de CSD Chat: chats y grupos del equipo, personas, notas de voz, adjuntos y Mi agente con recordatorios y notificaciones.
```

## Terceros (procesadores) de CSD Chat
Supabase (base de datos y archivos), Google Firebase Cloud Messaging (notificaciones), Vercel (hosting de la PWA), y, solo con consentimiento y en servidor, Anthropic y Groq/OpenAI (respuestas de Mi agente y transcripción de notas de voz). Sin rastreo publicitario.

## iPhone
La PWA (`chat.sgcconstructorasd.com`) **no necesita ficha** de tienda: se instala con «Compartir › Agregar a inicio». Web Push requiere iOS 16.4+ con la PWA instalada.

## Qué hace Xaviel (no se puede automatizar)
1. Play Console › Crear app › nombre, idioma español (RD), app (no juego), gratis.
2. Subir el AAB (`dist-store/csd-chat-<ver>-play.aab`) a **Pruebas internas** primero; activar Play App Signing con la **misma llave de subida** de CSD App.
3. Pegar la ficha, el formulario de Seguridad de datos, la clasificación de contenido, el público objetivo y el usuario de prueba de este documento.
4. Revisar `DATOS-Y-TERCEROS.md` del padre y la política de privacidad pública (regla CI13), y enviar a revisión.

## 2.87.0 — CSD Chat sin PIN por defecto (CI13)
- El PIN local al abrir CSD Chat es **opcional y viene apagado** (Ajustes › Seguridad › «Pedir PIN al abrir»). No cambia qué datos se recogen; sí cambia la protección por defecto: revisar la respuesta de Seguridad de datos / política si mencionaba el PIN como obligatorio.
- «Responder» en un mensaje viaja como cita dentro del texto (`> Autor: fragmento`); no hay dato ni tercero nuevo.
