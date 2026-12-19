# [POW-250] Trazabilidad de comandas aprobadas por Cocina/Barra en ventas de Caja

Objective: unificar el ciclo de estados de comandas post-KDS (`En preparación -> Listo -> Retirado -> Entregado`), registrar qué operador retira y entrega cada comanda, identificar de forma inequívoca el origen/destino (mesa, cuenta, cliente de mostrador o pedido web) y habilitar el seguimiento en tiempo real desde Caja, Pedidos web, Mesas y Turnos (en planes Premium con KDS).
Branch: `feat/pow-250-order-traceability` (from `develop`) · Runner: Vitest (`apps/api`), `pnpm typecheck`, `pnpm build`.

## Specs acordadas

- **S1 Ciclo de estados unificado (`PrepStatus`) y trazabilidad de operador.**
  - Estados visibles de un ítem:
    - `draft` -> **Sin enviar** (solo ítems de Mesas/Cuentas aún no confirmados por el mozo; invisibles para KDS).
    - `pending` -> **En preparación** (en cola de Cocina o Barra).
    - `ready` -> **Listo** (marcado por Cocina/Barra en KDS; `readyAt`).
    - `picked_up` -> **Retirado** (tomado de Cocina/Barra para llevar al cliente/mostrador/mesa; registra `pickedUpAt` y `pickedUpById`).
    - `delivered` -> **Entregado** (entregado al cliente/mesa; registra `deliveredAt` y `deliveredById`).
  - **Transición flexible acordada:**
    - `ready -> picked_up` (`POST /api/kds/items/:id/pickup` y `POST /api/kds/orders/:orderId/pickup`): registra `pickedUpAt = now()` y `pickedUpById = req.profileId`.
    - `picked_up -> delivered` (`POST /api/kds/items/:id/delivered` y `POST /api/kds/orders/:orderId/delivered`): registra `deliveredAt = now()` y `deliveredById = req.profileId`, conservando quién lo retiró (`pickedUpById`, `pickedUpAt`).
    - `ready -> delivered` directo (atajo en un clic cuando el mismo cajero/mozo retira y entrega en mano): registra al operador activo tanto en `pickedUpById`/`pickedUpAt` como en `deliveredById`/`deliveredAt`.
  - **Permisos para retirar/entregar:** operadores de salón, mostrador o pedidos web (`tables.open`, `orders.create` o `web_orders.decide`). Roles exclusivos de estación (`Barra` / `Cocina` sin permisos de salón/venta) mantienen `403 PERMISSION_REQUIRED`.

- **S2 Identificación inequívoca de origen/destino y cliente en Caja.**
  - Ventas de Caja (`POST /api/orders` y `/pos`): nuevo campo opcional `customerName` (**"Cliente / Referencia"**, máx. 80 caracteres) en el panel de cobro/carrito.
  - Etiqueta canónica de comanda (`orderLabel`) en KDS, notificaciones y seguimiento:
    - Mesa: `<Nombre de mesa>` (ej. `Mesa 4`) + `Ticket #N`.
    - Cuenta abierta: `<accountName>` (ej. `Barra - Juan`) + `Ticket #N`.
    - Pedido web: `<customerName>` o `Pedido web #N` + badge explícito `Retiro` / `Delivery` y `Ticket #N`.
    - Mostrador (Caja): `Mostrador #N · <customerName>` cuando se ingresó cliente/referencia, o `Mostrador #N` cuando no se ingresó.
  - En KDS (`GET /api/kds` y `KdsBoard`):
    - Cada tarjeta muestra badge de origen (`Mesa`, `Cuenta`, `Mostrador`, `Retiro`, `Delivery`) junto con el destino inequívoco y número de ticket.
    - La sección **"Listos recientemente"** incluye ítems en `ready` y `picked_up` recientes, mostrando destino y, si ya fue retirado, **`Retirado por <operador>`**.

- **S3 Seguimiento post-KDS en Caja, Pedidos web, Mesas y Turnos.**
  - **Panel/drawer `"Comandas"` en Caja (`/pos`, planes Premium):**
    - Botón `"Comandas"` en la barra superior de Caja con contador en vivo de ítems en estado `Listo` (`ready`) pendientes de retiro/entrega.
    - Consulta `GET /api/kds/tracking` (ventas de mostrador y pedidos web aceptados/cobrados del turno abierto o jornada activa).
    - Pestañas `Activas` (con al menos un ítem en `En preparación`, `Listo` o `Retirado`) y `Entregadas` (todos los ítems `Entregado`).
    - Por cada pedido muestra origen (`Mostrador` / `Retiro` / `Delivery`), cliente, ticket, hora, estado de cada ítem por estación (`Cocina` / `Barra`), quién retiró/entregó cada ítem y acciones individuales (`Retirar`, `Entregar`) y grupales (`Retirar listos`, `Entregar todo`).
  - **Modal `"Ventas recientes"` en Caja (`/pos`):** en planes Premium muestra badges de estado de preparación y trazabilidad de retiro/entrega de los ítems.
  - **Pedidos web (`/incoming`):** en pedidos aceptados/historial (planes Premium) muestra resumen de preparación en la fila y, al expandir el detalle, el estado de cada ítem con quién lo retiró/entregó y botones `Retirar` / `Entregar`.
  - **Mesas (`TableOrderPanel`):** incorpora el estado `Retirado` (`Retirado · <operador>`), botón `Retirar` junto a `Entregar` en ítems `ready`, y botón `Entregar` en ítems `picked_up`, mostrando quién retiró/entregó.
  - **Detalle de Turno (`ShiftDetailDialog`):** incluye `customerName` en ventas de mostrador/web y resumen de estado/trazabilidad de ítems.

- **S4 Notificaciones en tiempo real (SSE + Campanita) para Caja.**
  - Nuevo hint SSE `caja-items-ready` hacia `CAJA_AUDIENCE` (`cash.open`, `cash.close`, `web_orders.view`) emitido cuando Cocina/Barra marca `ready` uno o más ítems de un pedido de Caja o Web (no mesa/cuenta).
  - `PosShell` agrega entrada en `NotificationBell` (`kind: 'ready'`, título `Comanda lista · <label>`, cuerpo con cantidad de ítems listos y enlace a `/pos` o `/incoming`).
  - Nuevo hint `caja-orders-changed` en escrituras de KDS, ventas y pedidos web para refrescar en vivo el contador y el drawer `"Comandas"` en `/pos` y la lista de `/incoming`.
  - Para órdenes de Mesas/Cuentas se conserva sin cambios la alerta existente `items-ready` (`WaiterReadyAlert`) dirigida al mozo que cargó cada ítem.

## Criterios de aceptación (POW-250)

- [x] Se documenta y acuerda el flujo de estados y pantalla(s) de seguimiento para pedidos de Caja post-KDS.
- [x] Toda comanda lista muestra de forma inequívoca a qué mesa, cliente o pedido pertenece.
- [x] Se puede visualizar el estado actual del pedido (`En preparación`, `Listo`, `Retirado`, `Entregado`) también para ventas originadas en Caja.
- [x] Queda registrado qué usuario retiró/entregó la comanda lista.

## Verificación

- Migración `20261219120000_order_item_pickup_traceability` aplicada en `pos_system` y `tano_test`.
- `pnpm typecheck`: verde en `packages/shared`, `apps/api` y `apps/web`.
- Vitest (`apps/api`): 8 suites / 80 tests pasando (`caja-traceability`, `kds`, `waiter-alerts`, `realtime-hints`, `realtime-flows`, `cash-shifts-sales`, `orders`, `web-orders`).

