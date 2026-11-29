# EB · App · F0 — Preparación (solo lectura) · 28-nov-2026

Rama `feature/eb-app-f0` desde `origin/dev` `054ff5af`. Worktree `../csd-app-eb` (CQ6; el árbol `csd-app` en `main` tiene 5 archivos modificados ajenos: `android/*.gradle`, i18n — no se tocaron).
Grafo: `graphify update .` → `Built from commit: 054ff5af` (10 717 nodos). Todo lo de abajo está confirmado con archivo:línea; el grafo solo ubicó.

## 1. Contratos de SGC ya presentes en `techcsd/SGC@dev` (SQL; **no verificado que estén aplicados en la BD dev**)
| Contrato | Archivo SGC | Firma / efecto |
|---|---|---|
| Ubicaciones de almacén | `sql/2026-11-28-eb-ubicaciones.sql` | `sgc.bodega_ubicaciones`, `sgc.stock_por_ubicacion`, `sgc.obra_ubicaciones`; **`sgc.stock_por_bodega_ubicacion(p_articulo uuid, p_bodega uuid)` → `(ubicacion_id, odoo_location_id, nombre, ruta, principal, cantidad, implicita)`** (grant `authenticated`). Sin subdivisiones devuelve 1 fila `implicita=true` con el total. |
| Origen en salida | `…eb-f3-ubicacion-origen-salida.sql` | `salidas_inventario.ubicacion_origen_id` (NULL = como hoy; se valida que pertenezca a la bodega). |
| Destino en entrada libre | `…eb-f3-ubicacion-destino-entrada.sql` | columna `ubicacion_destino_id`, NULL = como hoy. Entradas de OC no la usan. |
| Conteo por ubicación | `…eb-f3-conteo-ubicacion.sql` | `conteo_fisico_abrir(p_bodega_id, p_ciego, p_ubicacion_id default null)` (firma nueva; la de 2 args se elimina). Bodega con >1 ubicación **exige** elegir ubicación. |
| Cuarentena | `…eb-cuarentena-deprecacion.sql` + `…eb-f4-retiro-sin-cuarentena.sql` | parámetro `inventario_cuarentena_activa` (el 2º SQL lo pone en `false`); **`retiro_recibir(p_id, p_foto_path, p_firma_path, p_notas, p_disposicion, p_proveedor_id)`** con `p_disposicion ∈ descarte|devolucion|reparacion` (devolución/reparación exigen proveedor). Estado en prod (según SQL, 28-nov): saldo 0, 0 retiros en cuarentena. |
| Pausa por agente / Oficina 3D | `…eb-f8-oficina3d-*.sql` | solo SGC; la app no lo usa (F5 solo lectura). |

**Pendiente de SGC (no encontrado en `dev`):** imprimir conduce / «pendiente de ubicación de obra» (F2) — no vi RPC/columna con ese estado; la app lo muestra con capacidad detectada y motivo genérico hasta que exista.

## 2. Mapa de impacto (archivo:línea)
- **Stock (F1):** `core/services/inventario.service.ts:779` `stockArticuloBodega` (total por bodega; lee `stock_por_bodega`, `:897`). Consumidores: `pages/inventario/articulo-detalle/articulo-detalle.ts:126,200`, `entrada/entrada.ts:218`, `salida/salida.ts:188`; `shared/ui/articulo-picker/articulo-picker.ts:35,73` (`stock` input), `pages/obra/recursos/recursos.ts`. Conteo: `pages/inventario/conteo*`. **No existe hoy ningún concepto de ubicación en la app** (0 hits de `bodega_ubicaciones`, `stock_por_bodega_ubicacion`, `obra_ubicaciones`, `inventario_cuarentena_activa`). Offline: Dexie `catalogos` (sin sello de hora por cifra de stock → hay que agregarlo).
- **Conduce (F2):** `pages/transporte/conduce-detalle/conduce-detalle.html:61` solo «Descargar PDF»; `conduce-detalle.ts:499` `descargar()`; `core/services/conduce-pdf.service.ts:344` `webDownload` (blob + `<a download>` local, correcto). Creación: `transporte/generar-conduce/generar-conduce.ts`, `conduce-externo/conduce-externo.ts`, `core/services/conduces.service.ts`.
- **Cuarentena (F3) — superficie real, pequeña (5 archivos):** `core/models/retiro.model.ts:7,87` (estado `en_cuarentena`), `pages/inventario/retiros/retiros.ts:20` y `retiros.scss:62`, `pages/transporte/apoyo-transporte/apoyo-detalle.html:46` («Dañado (va a cuarentena)»), `crear-apoyo.html:134` («…vuelve al almacén (cuarentena)»). Además `inventario/retiro-nuevo`, `retiro-detalle` (flujo recibir/disponer) — a revisar contra el nuevo `retiro_recibir` de 6 args.
- **GPS/tracking (F4):** `core/services/tracking.service.ts` — `getPosition(timeout 12000)` `:212`, `watchPosition timeout 30000` `:390`, `registrar_posiciones` lote `:632`, error `rechazó el lote` `:655`, clasificación permiso `:369`; `core/services/permissions.service.ts`; `shared/util/friendly-error.util.ts:47,151`.
- **Realtime (E-08):** canales en `agentes.service.ts:108` (nombre con UUID, `removeChannel` al desuscribir `:112`), `mensajes.service.ts:416,434`, `notificaciones.service.ts:346-369` (ya usa `await removeChannel` y comentario de la carrera `:321`), `seguimiento.service.ts:161` (canal fijo `'seguimiento-posiciones'` → candidato a duplicado).
- **Service worker (E-05):** `core/services/update.service.ts:71,86,193`; filtro `error-report.service.ts:88-90`.
- **Agentes (F5):** ya hay `pages/tecnologia/agentes/agentes.ts` (ruta `tecnologia/agentes`, `app.routes.ts:1110`, `canActivate: [authGuard, pinGuard]`) + `core/services/agentes.service.ts` + modelo. Gate de UI = `ctx.esTecnologia()` (`agentes.ts:143`); gate real = RLS de SGC. **No hay guard de ruta propio** (el comentario de la ruta lo admite) → F5 pide «no-admin no ve nada ni por URL»: falta `moduleGuard`/predicado en la ruta.

## 3. Visor de imágenes (nota 10)
El visor de la app es `shared/ui/photo-viewer` (`photo-viewer.html`): **no tiene botón de descarga ni `<a download>`** (solo cerrar, flechas, contador). El defecto de la nota 10 es de la web (`Lightbox`); **en la app no aplica**. Si se quisiera «guardar foto» en nativo sería función nueva, no corrección → no se hace salvo OK.

## 4. Regla 18 / protección de ramas / carril de agentes (F5.2)
- (**Resuelto 28-nov:** Xaviel confirmó que la promoción automática de la PWA es lo correcto; el texto del prompt F5.2 quedó corregido.) `docs/AGENTES-APP.md`: el carril de agentes de csd-app **sí promueve la PWA a prod solo** (`agente-promocion.yml`, decisión de Xaviel 26-nov), **no** nativo/versión/offline/SW/guardianes (zona roja → quedan en dev). Esto **contradice** el texto del prompt F5.2 («no se auto-promueven»): lo reporto, no lo cambio (workflows = zona protegida).
- `gh api …/branches/{dev,main}/protection` → **404** con mi token (`permissions: admin=false`, push=true). No puedo afirmar si hay protección; `.github/branch-protection-dev.json` es solo propuesta ("NO aplicada"). **No verificado.**

## 5. Decisiones/defaults aplicados en F0
1. Trabajo en worktree nuevo, no en `csd-app` (tiene cambios ajenos sin commitear).
2. Sin commit/push/deploy (instrucción de Xaviel). Este doc queda sin commitear en `feature/eb-app-f0`.
3. No se probó nada contra Supabase (MCP `supabase` falló al conectar); no se verificó qué SQL de SGC está aplicado en dev/prod.
