# Realtime notifications (SSE + bell)
Objective: push new web orders to Caja in real time (SSE, polling kept as backstop) and keep an alert history in a bell. Branch: feat/realtime-notifications (from develop). Delivery: ask-on-risk. Runner: vitest (apps/api/test), `pnpm typecheck`, browser via Playwright.

## Specs
- S1 "Evento WebSocket emitido en el backend al registrarse un nuevo pedido web." (user chose SSE instead of WebSocket: event emitted when a web order is created, delivered over `GET /api/events`; only to the same tenant and only to operators with `web_orders.view`.)
- S2 "El frontend de Caja escucha el evento y muestra una alerta persistente en pantalla (no auto-descartable) con datos clave del pedido y enlace rápido a /incoming."
- S3 "La notificación permanece visible hasta que el usuario interactúe para cerrarla o ir a ver el pedido."
- S4 "No se duplican notificaciones si hay reconexiones de socket."
- S5 "agregar una campanita donde agreguemos las alertas" (bell in the top bar with unread count and a list; web orders now, ready items later).
- S6 Polling stays as a slower backstop (assumption, agreed in the comparison: "dejar el polling lento como red de seguridad"); on (re)connect the client refetches pending orders to catch up.

## Tasks
- T1 S1: API event emitter + `GET /api/events` stream + emit on public order creation (tests first) — inline — done (API 425/425)
- T2 S2,S3,S4,S6: web notifications store, SSE hook, richer persistent alert, shell integration — inline — done (browser: alert in 66 ms, stays after 12 s, offline/online reconnect = no duplicates)
- T3 S5: bell + popover in the top bar — inline — done (unread badge, list, mark read, clear)
- T4 browser verification, PR — inline — verification done; PR pending user go
- T5 (review follow-up) alert queue moved to the store so it survives navigation (S3), SSE streams closed on logout, bell a11y — inline — done (API 426/426; browser: alert persists Turnos->Reportes)

## Log
- L1 (2026-12-18) user: "Avanzá con SSE más campanita" after the ticket: "Cuando ingresa un nuevo pedido web, el usuario que está operando en Caja debe recibir una notificación en tiempo real mediante WebSocket ... La idea es realizar una investigacion, ver si es necesario instalar websocket o mantener el sistema de pulling actual. Si necesito que se reciban notificaciones, inclusive, agregar una campanita donde agreguemos las alertas"
- Decisions: auth via existing httpOnly cookie (`EventSource` withCredentials); single API instance (docs/deploy-coolify.md) so an in-memory emitter is enough; no server replay buffer, client dedupes by order id and refetches on open.

- L2 (2026-12-18) user: "Prefiero review nativa. Este ticket es demasiado extenso. Necesito que repasemos de todo. Necesito que uses haiku par que recorra todo el codigo que desarrollaste, ademas, necesito que pruebes todo el flujo rol por rol, identificando cada momento del flujo del bar que es necesario una alerta y demas"
- Native review approved (7 advisory); Haiku audit confirmed: alert lost on navigation (fixed), stream outlives logout (fixed). Known limit: permission changes mid-session do not close an open stream.
