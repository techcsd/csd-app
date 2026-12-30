# MOVIMIENTO.md — Sistema de movimiento de la app (CJ1-CJ4)

> Regla de la casa (CLAUDE.md): **todo "éxito" de la app vive en esta tabla** con su
> nivel. No se añade movimiento que no esté aquí. Niveles por defecto (CONTEXTO-43
> §CJ4). Paridad con el `docs/MOVIMIENTO.md` de la web (mismo contrato
> `MotionService.celebrar(tipo, datos)`). Todo es `transform`/`opacity`; nada de
> librerías nuevas. Reduce-motion (SO **o** ajuste "Animaciones: reducidas") lo anula.

## Tokens (src/styles/_tokens.scss)
`--motion-fast 150ms` · `--motion-base 220ms` · `--motion-slow 320ms` · `--motion-hero 1600ms` · `--ease-out cubic-bezier(.2,.8,.2,1)` · `--ease-in cubic-bezier(.5,0,.75,0)`.

## Infraestructura
- **Crossfade entre pantallas (CJ1):** `withViewTransitions({ skipInitialTransition:true })` en `app.config.ts` + `::view-transition-*(root)` en `styles.scss` (fundido + subida 8px, 220ms). Sin soporte = sin animación.
- **Ajuste de usuario (CJ1):** `MotionService` (`core/services/motion.service.ts`) guarda `completas|reducidas` por dispositivo y pone `.motion-reduced` en `<html>`. Selector en **Perfil › Animaciones**. `motion.reducido()` = la fuente única para que las celebraciones se salten.
- **Celebración (CJ2/CJ3) — HECHO:** componente global `app-celebracion` (`shared/ui/celebracion`, montado en `app.html`) + `MotionService.celebrar(Celebracion)`. Copia de los mocks `CJ2-conduce-creado.dc.html` / `CJ3-ruta-creada.dc.html` (keyframes/tiempos idénticos). No bloquea, se salta tocando el velo, `aria-live`, reduce-motion (SO o ajuste) = solo el check, variante **corta** 0,8s al encolar offline, vibración corta (`@capacitor/haptics`, solo nativo).
- **Momento mediano (CL2) — BASE HECHA, sin cablear:** componente global `app-momento` (`shared/ui/momento`, montado en `app.html`) + `MotionService.momento(tipo, datos?)`. 0,8 s, **sin velo**, `pointer-events:none` (nunca bloquea el siguiente toque), `aria-live`, reduce-motion = solo el check, vibración corta (nativo). Tipos (ids del catálogo): `entrada · salida · aprobado · firma · combustible · checklist · mantenimiento · mensaje · documento · uso · todo-enviado`. **Aún NO disparado desde las pantallas** (eso es la ola siguiente de CL2).
- **Directivas base (CL2) — HECHAS, reutilizables:** `shared/motion/` (standalone, tree-shakeable, todas respetan `MotionService.reducido()` y animan solo transform/opacity con los tokens). Selectores: `appStagger` (lista escalonada 30 ms ×8, 1ª carga), `appCountUp` (KPI que cuenta, 600 ms), `appFadeIn` (esqueleto→contenido), `appTabIndicator` (indicador de pestañas que desliza), `appEstadoPulse` (pulso del chip de estado), `appWizardStep` (entrada del paso), `appShake` (error que tiembla 1×), `appTapScale` (tarjeta a .98 al tocar). Importa `MOTION_DIRECTIVES` desde `shared/motion`.
- **Catálogo único (CL2/CL5):** `core/motion/catalogo-movimiento.ts` — registro tipado de TODO el movimiento (id, sistema, nivel, dónde, pantallas[], duración, curva, reducido, desde_version, preview_key, estado). Espeja la tabla `sgc.movimiento_catalogo` (CL5) para que el script de data-fix lo suba directo. Prueba unitaria `catalogo-movimiento.spec.ts`: id-usado ↔ registrado (sin filas muertas). **Paridad web (regla 5):** el registro gemelo de la web (`SGC/src/shared/motion/`) está pendiente (PROMPT-92); este archivo DEFINE el contrato que la web debe espejar (mismos ids/tiempos).

## Niveles
- **Grande** (≤1,6s, overlay `app-celebracion`): solo **conduce creado** y **ruta creada**.
- **Mediano** (0,8s, sin overlay — caja/gota con check): recepción confirmada, requisición enviada/aprobada, "todo enviado" al vaciar la cola offline, combustible registrado.
- **Simple** (el resto): el toast con check que ya existe (`ToastService.success`).

## Mapa momento → archivo:línea → nivel
| Momento | Archivo:línea | Nivel | Animación |
|---|---|---|---|
| Conduce interno creado/emitido | `pages/transporte/generar-conduce/generar-conduce.ts` (éxito de enviar) | **grande** | papel que sube → sello EMITIDO → carpeta (CJ2) |
| Conduce externo creado | `pages/transporte/conduce-externo/conduce-externo.ts` (éxito de crear) | **grande** | CJ2 |
| Comprar en ferretería | `pages/transporte/ferreteria/ferreteria.ts:167` | mediano | es una COMPRA, no un conduce → check (no CJ2) |
| Ruta creada | `pages/transporte/rutas/crear-ruta.ts:830` (`done.set(true)` tras `crear_ruta_app`) | **grande** | camión CSD cruzando + pines (CJ3) |
| Ruta iniciada / terminada | `pages/transporte/conduces-pendientes/conduces-pendientes.ts:237`; fin de ruta | **grande (corto 0,8s)** | variante corta del camión, sin velo (CJ3) |
| Recepción de material confirmada | `pages/inventario/recibir/recibir.ts:137,289` | mediano | caja con check |
| Requisición enviada | `pages/solicitudes/*` (crear/enviar) | mediano | check |
| Requisición aprobada | `pages/solicitudes/detalle/detalle.ts:276` | mediano | check |
| Combustible registrado | `pages/transporte/combustible/combustible.ts` (éxito de submit) | mediano | gota que llena |
| "Todo enviado" al vaciar la cola offline | sync badge / al drenar el outbox | mediano | check |
| Echada aprobada/rechazada | `pages/transporte/por-aprobar/por-aprobar.ts:145,181,211` | simple | toast con check |
| Uso de vehículo tomado/soltado/recibido | `pages/transporte/uso-vehiculo/uso-vehiculo.ts:215,237` | simple | toast con check |
| Alquiler: supervisor del cliente confirma lo reportado / combustible de alquiler guardado | `pages/alquiler/alquiler-contrato/alquiler-contrato.ts` (`confirmar`); `pages/alquiler/alquiler-combustible/alquiler-combustible.ts` (`enviar`) | simple | toast con check (EM10) |
| Conduce firmado / parada entregada | `pages/transporte/conduce-detalle/conduce-detalle.ts:179`; `conduces/conduces.ts:356` | simple | toast con check |
| Solicitud de compra / movimiento enviada | `pages/compras/solicitud-compra/solicitud-compra.ts:155`; `transporte/solicitud-movimiento/crear-solicitud-movimiento.ts:183` | simple | toast con check |
| Mantenimiento cerrado (con «Próximo mantenimiento…») / recordatorio a alguien de mi equipo | `transporte/mantenimiento-cierre` (`confirmar`); `mi-agente` (`recordarle`) | simple | toast con check (EN1/EN3); el cierre conserva su `motion.momento('mantenimiento')` |
| Foto de reunión guardada / acta rehecha | `reuniones/reunion-detalle`, `reuniones/grabar` (`fotoAgregar`); `reuniones/acta-ia` (`reprocesar`) | simple | toast con check (EO4/EO11) |
| Documento en cola, PDF guardado, transferencia ofrecida, etc. | varios `toast.success` | simple | toast con check |
| A6 — "Hoy" (KPIs + feed de actividad del día) en Home | `pages/home/home.ts` (`cargarHoy`/polling 30s foreground) · `home.html`/`.scss` | simple | reutiliza `appCountUp` (KPIs) + `appStagger` (feed) + `appFadeIn` (entrada de la tarjeta) — IDs ya catalogados (`kpi-countup`/`lista`/`skeleton-fade`), sin ID ni overlay nuevo; sin Realtime/mapa en la app (decisión explícita de batería/datos — eso vive solo en el tablero en vivo de la web) |

**Offline:** al **encolar** (sin señal), la celebración grande se degrada a la versión corta *"Guardado, se enviará"* (mediano); la grande **no se repite** al sincronizar después.

## Estado
- ✅ CJ1 (tokens, View Transitions, ajuste de usuario), CJ4 (esta tabla), CJ2/CJ3 (`app-celebracion` + `celebrar()`, disparadores en generar-conduce/conduce-externo/crear-ruta) — 2.45.0.
- ⏳ Los **medianos con check** (recepción/requisición/combustible/"todo enviado") usan hoy el toast; subirlos a la caja/gota con check es refinamiento futuro.

## EM6 — entradas y salidas compartidas (2.87.0)
Paridad con la web (mismas clases `.mv-*`, mismos tokens). `animate.enter` / `animate.leave` (Angular 21) en los componentes compartidos; solo `opacity`/`transform`; con «Reducir movimiento» (SO o ajuste) solo cambia la opacidad.
| Patrón | Clases | Dónde (componente compartido) | Duración |
|---|---|---|---|
| Hoja inferior | `mv-fade-in/out` (velo) + `mv-sheet-in/out` (panel, desde abajo) | `shared/ui/bottom-sheet` | 320 ms / 220 ms |
| Diálogo de confirmación | `mv-fade-in/out` + `mv-pop-in/out` | `shared/ui/confirm-dialog`, `shared/ui/big-confirm` | 220 ms / 150 ms |
| Toast | `mv-toast-in` (sube) · `mv-fade-out` | `shared/components/toast-host` | 220 ms / 150 ms |
| Estado vacío | `mv-fade-in` | `shared/ui/empty-state` | 220 ms |
Guardia: `src/app/shared/motion/entrada-salida.spec.ts` falla si uno de estos componentes pierde `animate.enter` o `animate.leave`. **Pendiente:** el barrido pantalla por pantalla de los `@if` (menús, avisos, errores de formulario, barra de sincronización) queda para la siguiente ronda; no se hizo ni probó en teléfono de gama baja.

### EM6 — barrido de pantallas (2.87.x)
Mismas clases `.mv-*` y misma regla (solo opacity/transform, reduce-motion ya cubierto por el CSS global). Sin ID ni clase nuevos.
| Patrón | Dónde | Clases |
|---|---|---|
| Hoja inferior propia | `transporte/conduce-transferencias` (aceptar transferencia), `transporte/conduces` (entregar parada, ruta viva), `transporte/conduces-por-cerrar` (motivo) | velo `mv-fade-*` + panel `mv-sheet-*` |
| Modal de motivo/confirmación | `transporte/conduce-externo-detalle` (anular), `transporte/por-aprobar` (corregir, rechazar), `inventario/retiro-detalle` (cancelar), `admin/usuarios` (contraseña), `solicitudes/pedir` (duplicado) | velo `mv-fade-*` + caja `mv-pop-*` |
| Visor de foto / resultado / selector | lightboxes de `inventario/articulo-detalle`, `inventario/recibir`, `transporte/conduce-detalle`, `echada-detalle`, `mi-actividad`, `reportar-vehiculo`; `transporte/importar` (resultado); `transporte/mantenimientos-general` (selector de vehículo); `mi-agente` (lectura de reporte) | `mv-fade-*` |
