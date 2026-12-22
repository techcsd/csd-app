# QA 2.86.2 — hotfix CSD Chat vacío (EM7)

Versión de origen: 2.86.1

**Causa (reproducida en Edge headless con el mismo CSS):** `chat-shell.scss` aplicaba `::ng-deep > * { height: 100% }`
a todos los hijos de `<main>`, incluido el `<router-outlet>`, que va ANTES de la pantalla enrutada. El outlet ocupaba el
100 % del alto, la pantalla quedaba empujada fuera y recortada por `overflow: hidden`: se veía la barra de pestañas y
Chats vacío. Descartados por lectura de código: inyección de `InventarioService`/`MiAgenteService`, `pinGuard`.
La hipótesis (b) (crash de Dexie 20-dic) sigue sin verificarse en teléfono.

**Arreglo:** selector `::ng-deep > router-outlet + *`. Spec: `chat-shell.spec.ts`.

## Casillas (pendientes, las hace Xaviel)
- [ ] iPhone (PWA `chat-dev.`): inicia sesión y se ven los chats / el encabezado «Mensajes».
- [ ] Android (APK CSD Chat dev): igual.
- [ ] Pestañas Grupos / Personas / Ajustes también se ven completas.
- [ ] Actualización in-app 2.86.1 → 2.86.2 desde la versión anterior.
