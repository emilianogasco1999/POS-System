# Waiter order flow — table opening, order confirmation, KDS fix, ready alerts

Objective: let waiters open tables without leaving them stuck, confirm an order before it reaches kitchen/bar, free tables when emptied, fix the KDS "mark all ready" 500, and notify the waiter who loaded each item when it becomes ready (SSE-ready design).
Branch: `feat/waiter-order-flow` (from `develop`) · Delivery: `ask-on-risk` · Forecast: ~900 authored lines, several work-unit commits · Runner: Vitest (`apps/api`), `pnpm typecheck`, `pnpm --filter @tano/web build`.

## Specs

- **S1 KDS "mark all ready" must not 500.** Request verbatim: `"existe un boton para marcar todo como listo, sin embargo da error 500 internal error POST http://localhost:4000/api/kds/orders/10494/ready?station=kitchen"`.
  - Root cause: `apps/web/components/kds/kds-api.ts` posts `null` as JSON body; the API's strict `express.json()` rejects `"null"` (`entity.parse.failed`), and `errorHandler` maps that 400 to 500.
  - Fix: send `{}`; the error handler answers 400 `{ error: 'Invalid JSON body' }` for `entity.parse.failed`. Test: POST with JSON `null` body to the endpoint.
- **S2 A table is occupied only when products are assigned.** Request verbatim: `"al presionar sobre una mesa, la misma cambia de estado a ocupada automaticamente ... En caso de que un mozo ingrese por equivocacion la mesa quedaria activa hasta que un administrador la pueda cerrar"` and `"Este estado debe pasar automaticamente a ocupado cuando se le asignan productos."`.
  - Tapping a free table opens the panel with no order. The first product added calls `openTable(tableId, [item])`; later ones use `addItems`. Closing the panel without adding anything creates nothing.
  - `TABLE_OCCUPIED` (409) on first add: reload, open the existing order, show a notice.
  - `POST /api/tables/:id/open` additionally requires `orders.create` when `items` is non-empty. (Assumption: opening an empty order stays `tables.open` only.)
  - No confirmation dialog (assumption, agreed: not needed once opening is deferred).
- **S3 Order confirmation before dispatch.** Request verbatim: `"Para que la comanda se despache deberia confirmar el mozo, es decir, deberia tomar el pedido y una vez que corrobore que el pedido es correcto deberia presionar confirmar pedido para que llegue a los sectores correspondientes."`
  - New `PrepStatus.draft` ("sin enviar"). Items added to table/account orders are created as `draft`; counter and web orders stay `pending`. KDS already filters `pending`, so drafts are invisible to it.
  - `POST /api/tables/orders/:id/send` moves every `draft` item to `pending` and sets `sentAt = now()`. Panel shows "Confirmar pedido (N ítems)" and a "Sin enviar" badge.
  - Drafts are editable by the waiter: remove an item and change its quantity, without PIN or `orders.void` (user decision: `"Si, aplicamos tu recomendacion."`). Sent items are not removable here.
  - Closing the panel with unsent items shows a warning. Charging with unsent items is blocked until confirmed (assumption).
  - Drafts count as occupying the table. Moving items preserves `draft`. Existing items stay `pending` (additive migration).
- **S4 Free the origin table when all its items move.** Request verbatim: `"Cuando todos los items de una mesa se mueven a otra, la mesa original debe quedar libre."`
  - In `moveTableItems`, if the source order has no items left, delete it in the same transaction (safe: no pending payments or splits are guaranteed earlier). Applies to named accounts too. (Assumption: delete, not cancel, to keep reports clean.)
- **S5 Permissions.** Request verbatim: `"un mozo no puede asignar productos a una mesa a no ser que tenga permisos de crear ventas"` and `"agregandole el permiso de \"anular venta\" desde roles y gestion"`.
  - No code change to the permission model. Base role "Mozo" gets `orders.create` for new tenants; existing tenants adjust it in Roles.
- **S6 Ready alerts for the waiter who loaded the item.** Request verbatim: `"el mozo deberia recibir una notificacion de cuando un producto cambia de estado"`, `"podriamos agregar numeros en cada sector del salon con el numero de notificaciones. Ademas de que deberia tener una alerta o popup que informe al mozo"`, `"Solo al mozo que cargó cada ítem"`.
  - Trigger: only `pending → ready`.
  - New nullable `OrderItem.addedById` (same migration as S3), set on every add path (open with items, add items, moved items keep theirs).
  - `GET /api/tables/alerts` returns the caller's `ready` items (itemId, orderId, tableId/name, area, productName, quantity, readyAt), index on `(tenantId, addedById, prepStatus)`; supports `If-None-Match`/ETag so unchanged polls answer 304.
  - Web: per-area badge on the tables map (sum of the caller's ready items), badge on the "Mesas" nav entry, and a non-modal popup (same pattern as `NewWebOrderAlert`) detecting new items via known IDs. Alerts clear when the item is delivered.
  - First version: no sound.
- **S7 SSE-ready design (not implemented now).** Request verbatim: `"en algun futuro podamos agregar Server-Sent Events (SSE) ... una peticion cada 5 segundos se me ocurre que consume muchos recursos en la vps"`.
  - Server seam: `markItemReady`/`markOrderStationReady` call one `notifyItemsReady(items)` function (no-op publisher now) so an SSE or LISTEN/NOTIFY publisher plugs in later.
  - Client seam: a `useWaiterAlerts` hook over an `AlertTransport` interface; the polling transport ships now (visible tab only, 10–15 s, ETag/304), an `EventSource` transport replaces it later with the same payload type in `@tano/shared`.
  - Documented constraints for later: in-process pub/sub works for one API instance only (multi-instance needs Postgres LISTEN/NOTIFY or Redis); Coolify/Traefik must not buffer `text/event-stream`.

## Tasks

| ID | Specs | Description | Route | Status | Commit / Evidence |
|---|---|---|---|---|---|
| T1 | S1 | Send `{}`; error handler 400 for `entity.parse.failed`; regression test | inline | done (RED 500 -> GREEN; api 370/370, typecheck green; Risk: none) | `fd161de` |
| T2 | S2, S5 | Lazy table open in web + `orders.create` guard on open with items + Mozo base role | inline (high risk: item 2 permissions guard, item 3 open-with-items now needs `orders.create`) | done (RED 201 vs 403 -> GREEN api 373/373, typecheck, eslint on touched files; browser check done as Lucía: Mesa 4 free -> occupied only after the first product; Mesa 6 stays free after closing the panel empty) | `75e9737` |
| T3 | S3, S6 | Migration (`draft`, `addedById`), builder sets `draft`/`addedById`, send/edit/remove draft endpoints + tests | inline (high risk: item 1 schema migration, item 3 KDS/contract) | done (RED 9/11 failed -> GREEN api 384/384, typecheck; migration applied to the local dev DB; web UI NOT updated yet, see T4) | `e1a3af8` |
| T4 | S3 | Panel UI: confirm button, "Sin enviar" badge, edit/remove draft, close warning, charge block | inline | done (typecheck; browser as Nico: drafts, +/-/remove, charge disabled, close warning, confirm -> Pendiente, last draft removed frees the table; no web test runner in the repo) | `dee392e` |
| T5 | S4 | Delete empty source order after moving all items + tests | inline (high risk: item 1 deletes/cancels stored orders) | done (RED 2 failed -> GREEN api 385/385, typecheck; browser as Nico: Mesa 4 free after moving its only item to Mesa 6) | `953aafd` |
| T6 | S6, S7 | `notifyItemsReady` seam, `GET /api/tables/alerts` with ETag + tests | inline | done (RED: suite could not load -> GREEN api 394/394, typecheck; Risk: none, additive read-only endpoint + no-op seam) | `ae58488` |
| T7 | S6, S7 | `useWaiterAlerts` + polling transport, area/nav badges, popup | inline | pending | — |
| T8 | S1–S7 | Independent verification of high-risk units (T2, T3, T5) over the whole document | delegated read-only verifier | pending | — |

## Log

- **L1 (2026-12-17, user):** "vamos a trabajar en una serie de mejoras: 1. Como mozo, al presionar sobre una mesa, la misma cambia de estado a ocupada automaticamente y al cerrar queda pendiente. En caso de que un mozo ingrese por equivocacion la mesa quedaria activa hasta que un administrador la pueda cerrar. Podriamos agregar una confirmacion para cambiar o no el estado. Este estado debe pasar automaticamente a ocupado cuando se le asignan productos."
- **L2 (2026-12-17, user):** permissions via roles (S5); confirm-order flow (S3); moving all items frees the table (S4).
- **L3 (2026-12-17, user):** "Si, aplicamos tu recomendacion." (drafts freely editable by the waiter) and KDS 500 report (S1).
- **L4 (2026-12-17, user):** ready alerts: "Solo al mozo que cargó cada ítem, armemos el plan." plus the SSE-later requirement (S6, S7).
- **L5 (2026-12-17):** Evidence: tables are occupied iff an `open` order exists (`tables.routes.ts:95`); `OrderItem` has no author; KDS filters `prepStatus: 'pending'` (`kds.ts:38`); `moveTableItems` leaves the source `open` with total 0 (`table-orders.ts:337`); KDS 500 reproduced from the pasted log (`entity.parse.failed`, body `'null'`). Existing alert pattern: `pos-shell.tsx` polling + `new-web-order-alert.tsx`.
- **L6 (2026-12-17, user):** "Aprobado, arrancá con el fix del KDS. Dejamos SSE para otro momento" (SSE implementation out of scope; only the seams of S7 stay).
- **L7 (2026-12-17):** T1 done on `feat/waiter-order-flow`. Next: T2.
- **L8 (2026-12-17):** T2 done. UI check in the browser was attempted with the demo profile and the seeded PIN was rejected (1 attempt, no retries to avoid lockout), so the lazy-open flow is verified by typecheck/lint only, not end to end. Existing tenants keep their Mozo role without `orders.create` until edited in Roles.
- **L9 (2026-12-17, user):** "el pin para cualquier tipo de rol es 111111". Browser verification of T2 completed with it (Lucía/Administrador); the test order on Mesa 4 was voided afterwards. The Mozo role was not exercised in the UI.
- **L10 (2026-12-17):** T2 verified in the browser as Nico (Mozo): Mesa 4 free -> occupied with the first product (ticket #1388); the test order was voided. The local Mozo role already carries `orders.create` and `orders.void`, so the "No tenés permiso para cargar productos" branch was not reachable in the UI.
- **L11 (2026-12-17):** T3 done. API behaviour: table/account items are created `draft` with `addedById`; `POST /api/tables/orders/:id/send`, `PATCH|DELETE /api/tables/orders/:id/items/:itemId` (orders.create); charging and charging a split part answer 409 `UNSENT_ITEMS` while drafts exist; removing the last draft deletes the empty order (response `{ data: null }`), which also frees the table (decision added: same as S4). Existing tests that open with items and expect the KDS/charge now confirm first. **Until T4 ships the web UI has no "Confirmar pedido" button, so the dev branch must not be merged or deployed between T3 and T4.**
- **L12 (2026-12-17):** T4 done and verified in the browser as Nico (Mozo). The web UI now matches the T3 API, so the T3-T4 merge restriction is lifted. Not verified end to end: KDS screen showing the confirmed comanda (covered by API tests only), and the tile does not show an unsent-items marker (left out on purpose).
- **L13 (2026-12-17):** T5 done. `deleteOrderIfEmpty` deletes the empty order, but when it has any payment attempt row (even cancelled) the FK forbids deleting, so it is cancelled instead (`cancelReason: 'Ítems movidos a otra cuenta'`): found by the existing PAYMENT_IN_PROGRESS test returning 500. The move endpoint now answers `source: null` when the origin was released; the web dialog closes the panel in that case.
- **L14 (2026-12-17):** T6 done. `GET /api/tables/alerts` returns the caller's own `ready` items on open table/account orders (`WaiterAlert` in `@tano/shared`); the 304 comes from Express's default weak ETag, no custom code. `notifyItemsReady` lives in `application/item-events.ts` (`onItemsReady` to subscribe, listener errors swallowed) and is called from `markItemReady` and `markOrderStationReady` (now `updateManyAndReturn`, so the event carries exactly the ids that changed).
