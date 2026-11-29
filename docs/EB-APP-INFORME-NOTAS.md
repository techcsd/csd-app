# EB · App · Informe final por nota (PROMPT-159) · 29-nov-2026

Versión de la app: **2.75.0** (antes 2.74.0 → 2.74.2 en prod). Evidencia = archivo/PR/comando. Lo que **no** se probó está dicho como tal.

## Notas de Xaviel (1–10)
| # | Nota | Lado app | Estado | Evidencia |
|---|---|---|---|---|
| 1 | Proveedores de tecnología | Solo lectura + contacto (EA1, v2.73.0) | **Ya hecho (EB1 repetida).** El hueco es de dato: SGC verificó el 28-nov que prod tiene 5 proveedores de API y 0 de puertas/cerraduras | `SGC docs/EB-F7-NOTAS.md`; falta nombre/teléfono (Xaviel) |
| 2 | Cédulas por IA al importar personal | Importación con IA = solo web | **Ya hecho (EB2 repetida), funciona en dev** (smoke con cédula sintética) | `SGC docs/EB-F7-NOTAS.md`; `PARIDAD.md` EA |
| 3 | Agentes que mandan código a dev/prod | Vista **solo lectura** (Ingeniero/Guardián), guard de ruta, PR de agentes no se aprueban desde la app, aviso `agente_ingeniero_bloqueado` abre la vista | **Hecho (app)**. Promoción automática de la PWA = decisión de Xaviel (28/29-nov) | `agentes.ts/.html`, `tecnologiaGuard`, `notificaciones.service.ts:451`; probado: capataz → /403 (Xiaomi) y gerencia ve la vista; `docs/AGENTES-APP.md` |
| 4 | Logo de «Empresa» | La app no tiene módulo Empresa | **No aplica a la app**; en SGC funciona (política + repro dev) | `SGC docs/EB-F7-NOTAS.md` |
| 5 | Oficina 3D + agentes de código | Oficina 3D = solo web (admin); la app tiene la lista de solo lectura | **Web (SGC-F8)**; app = lista | `PARIDAD.md` EB |
| 6 | Error en Administración › Unidades | Pantalla/edge de SGC (Odoo 19 `uom.uom`) | **No es de la app** | — |
| 7 | Reportes y errores del sistema | Errores de la app E-01…E-08 (abajo) y el reporte «BORRADOR» (R-06) | **Hecho (app)**; el cierre de reportes en Soporte es de SGC | tabla F4 abajo; R-06: `borrador.ts` |
| 8 | Sincronización con Odoo | Edge/cola de SGC | **No es de la app** | — |
| 9 | Conciliación con Odoo | Edge/cola de SGC | **No es de la app** | — |
| 10 | Descarga de la foto del vehículo abre otra ventana | El visor de la app (`photo-viewer`) **no tiene botón de descarga** | **No aplica a la app** (defecto del `Lightbox` de la web) | `shared/ui/photo-viewer/photo-viewer.html` |

## Fases
| Fase | Qué | Estado |
|---|---|---|
| F0 | Mapa de impacto | Hecho (`docs/EB-APP-F0.md`) |
| F1 | Ubicaciones de almacén | **Hecho en lo que la app puede.** Selector en Salida/Entrada/Conteo (solo con >1 ubicación; viaja por el outbox; stock mostrado = el de la bodega); **desglose por ubicación en el detalle del artículo** con hora «guardada a las HH:MM» cuando la cifra viene de caché (offline). Criterio de cifras: **15/15 coinciden** app = RPC nuevo = tabla de la web (5 artículos × 3 almacenes, dev) — ninguno con subdivisiones; con subdivisiones se probó con 2 ubicaciones de prueba (900 + 100 = 1000, ya borradas). **Cerrado en 2.76.0:** selector en **conduce** y **requisición** vía `conduce_fijar_ubicacion_origen` (ver HANDOFF 29-nov). *(Antes: bloqueado en SGC —)* selector en conduce y requisición (no hay parámetro `p_ubicacion_*` en `crear_conduce_*` ni en el despacho; la web escribe la columna directo, la app solo escribe por RPC/outbox) |
| F2 | Conduce | **Imprimir hecho** (móvil: hoja de compartir con icono de imprimir; escritorio: iframe). «Pendiente de ubicación de obra»: la app lo muestra si SGC emite el estado (hoy no existe en SGC). Obra como origen/destino: **sin contrato**. «BORRADOR» (reporte R-06 de Raykler = borradores de Claude, no de conduce): la app solo conocía 4 tipos de borrador; ahora reconoce **todos** (mantenimiento, bitácora, equipos tecnológicos…) con su título, y «Editar antes de crear» ya no lleva a /home (mantenimiento → `/transporte/mantenimientos-general`). Verificado en UI |
| F3 | Cuarentena | Hecho (sin menciones en la UI) |
| F4 | Errores | E-08 corregido (canal de seguimiento con nombre único); E-02/E-03 una vez por sesión y causa; E-01 (DM-25), E-04 (`vercel.json`), E-05 (auto-reparación + precache atómico), E-07 (helper DU1) **ya estaban resueltos** con evidencia en `docs/EB-APP-F0.md`. **Sin tests propios del tracking** (el servicio no es instanciable sin el plugin nativo); cerrar en SGC-F9 |
| F5 | Agentes (solo lectura) | Hecho |
| F6 | Pruebas/doc | `ng test` 131, build con guards, HANDOFF/PARIDAD, `graphify update .` |

## Qué necesita SGC (nombres exactos)
1. `sgc.crear_conduce_transportista` / `crear_conduce_simple` (y el RPC de despacho de requisición): añadir `p_ubicacion_origen_id uuid default null` (mismo patrón que `registrar_salida_app`) → la app podrá poner el selector en conduce y requisición.
2. Estado `pendiente_ubicacion_obra` en `odoo_sync_estado` del conduce (la app ya lo pinta).
3. Contrato de **obra como origen/destino** del conduce desde la app (hoy solo bodega).

## No probado
Push real del aviso del Ingeniero, GPS en segundo plano, iOS, un almacén **real** con subdivisiones, la instalación in-app del **APK de prod**, y la actualización in-app a **2.75.0** (el teléfono quedó bloqueado con credencial; el código del actualizador no cambió desde 2.74.2).
