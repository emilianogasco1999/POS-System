# Realtime notifications (SSE + bell)
Objective: push new web orders to Caja in real time (SSE, polling kept as backstop) and keep an alert history in a bell. Branch: feat/realtime-notifications (from develop). Delivery: ask-on-risk. Runner: vitest (apps/api/test), `pnpm typecheck`, browser via Playwright.

## Specs
- S1 "Evento WebSocket emitido en el backend al registrarse un nuevo pedido web." (user chose SSE instead of WebSocket: event emitted when a web order is created, delivered over `GET /api/events`; only to the same tenant and only to operators with `web_orders.view`.)
- S2 "El frontend de Caja escucha el evento y muestra una alerta persistente en pantalla (no auto-descartable) con datos clave del pedido y enlace rápido a /incoming."
- S3 "La notificación permanece visible hasta que el usuario interactúe para cerrarla o ir a ver el pedido."
- S4 "No se duplican notificaciones si hay reconexiones de socket."
- S5 "agregar una campanita donde agreguemos las alertas" (bell in the top bar with unread count and a list; web orders now, ready items later).
- S6 Polling stays as a slower backstop (assumption, agreed in the comparison: "dejar el polling lento como red de seguridad"); on (re)connect the client refetches pending orders to catch up.

- S7 "vamos a realizar estas mejoras que encontro haiku" except "Encargado y Administrador: no se enteran de la diferencia de caja al cerrar turno, ni de que se acerca el fin de turno de otro. Tampoco hay aviso cuando otro operador acepta o rechaza un pedido web." and "Pedir la cuenta" (both OUT of scope). In scope, as push *hints* over the same stream (clients refetch through the existing endpoints, so authorization stays in the REST layer and polling remains the backstop):
  - S7a items sent to kitchen/bar -> KDS screens refresh (`kds-changed`)
  - S7b kitchen/bar marks ready, item delivered -> waiter refreshes their alerts (`items-ready`; waiters hold `tables.open`)
  - S7c Mercado Pago payment confirmed -> cashier/waiter (`payment-confirmed`, bell entry; QR dialog refreshes)
  - S7d table moved/split/charged/opened elsewhere -> other terminals refresh tables (`tables-changed`)
  - S7e order voided -> KDS refresh + bell entry for `orders.void` holders other than the actor (`order-voided`)
  - S7f shift closed elsewhere -> other terminals drop the closed shift (`shift-closed`); no cash difference in the payload
  - S7g incoming-orders page refreshes on `web-order` instead of waiting for its poll

## Tasks
- T1 S1: API event emitter + `GET /api/events` stream + emit on public order creation (tests first) — inline — done (API 425/425)
- T2 S2,S3,S4,S6: web notifications store, SSE hook, richer persistent alert, shell integration — inline — done (browser: alert in 66 ms, stays after 12 s, offline/online reconnect = no duplicates)
- T3 S5: bell + popover in the top bar — inline — done (unread badge, list, mark read, clear)
- T4 browser verification, PR — inline — verification done; PR pending user go
- T6 S7 backend: generic hint bus + audience filter + emitters (tests first) — inline — done (API 432/432)
- T7 S7 web: realtime bus + one shared EventSource, refresh hooks on KDS/tables/incoming/QR dialog, bell kinds — inline — done
- T8 S7 browser verification by role — inline — done (4 simulated devices; kds 39 ms, waiter ready 59 ms, tables 61 ms, void bell 26 ms, shift closed 70 ms). payment-confirmed only covered by API test (needs a linked Mercado Pago)
- T5 (review follow-up) alert queue moved to the store so it survives navigation (S3), SSE streams closed on logout, bell a11y — inline — done (API 426/426; browser: alert persists Turnos->Reportes)
- T9 (review follow-ups) real-flow API tests + per-session stream cap; web: hook file renamed, notification-permission helper, owner-bound store, poll constants + stale-response guard, always-mounted live region, sr-only unread text — inline — done (API 437/437; browser: faked SSE payment-confirmed x2 over 6 reconnects -> 1 bell entry)

## Log
- L1 (2026-12-18) user: "Avanzá con SSE más campanita" after the ticket: "Cuando ingresa un nuevo pedido web, el usuario que está operando en Caja debe recibir una notificación en tiempo real mediante WebSocket ... La idea es realizar una investigacion, ver si es necesario instalar websocket o mantener el sistema de pulling actual. Si necesito que se reciban notificaciones, inclusive, agregar una campanita donde agreguemos las alertas"
- Decisions: auth via existing httpOnly cookie (`EventSource` withCredentials); single API instance (docs/deploy-coolify.md) so an in-memory emitter is enough; no server replay buffer, client dedupes by order id and refetches on open.

- L2 (2026-12-18) user: "Prefiero review nativa. Este ticket es demasiado extenso. Necesito que repasemos de todo. Necesito que uses haiku par que recorra todo el codigo que desarrollaste, ademas, necesito que pruebes todo el flujo rol por rol, identificando cada momento del flujo del bar que es necesario una alerta y demas"
- Native review approved (7 advisory); Haiku audit confirmed: alert lost on navigation (fixed), stream outlives logout (fixed). Known limit: permission changes mid-session do not close an open stream.
- L3 (2026-12-18) user: "vamos a realizar estas mejoras que encontro haiku. o unico que no agregaremos de momento es: - Encargado y Administrador: no se enteran de la diferencia de caja al cerrar turno, ni de que se acerca el fin de turno de otro. Tampoco hay aviso cuando otro operador acepta o rechaza un pedido web. - Pedir la cuenta: no existe ese flujo en el código. Es una decisión de producto, no un aviso faltante."
- L4 (2026-12-18) user: "realiza las pruebas faltantes y soluciona las observaciones encontradas. Luego abri el pr a develop"
- Not verified: real Mercado Pago payment end to end, QR dialog in the browser.
