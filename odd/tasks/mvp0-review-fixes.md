# MVP0 — Correcciones de la revisión

Objetivo: resolver los avisos no bloqueantes de la revisión nativa de MVP0 (`mvp0-cimientos.md`, L11).
Rama: `feat/mvp0-foundations` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` (api, web) · Roles: Opus orquesta, Sonnet desarrolla, Haiku prueba.

## Specs

- **S1 Sesión revalidada.** `requireSession` rechaza con `401` la sesión de un negocio cancelado (`subscriptionStatus = cancelled`). `requireOperator` rechaza con `401` si el perfil de la sesión está inactivo (`isActive = false`) o bloqueado (`lockedUntil` en el futuro). Los `401` de sesión llevan `code`: `SESSION_REQUIRED` (sin sesión de negocio) u `OPERATOR_REQUIRED` (sin operador válido); los mensajes actuales no cambian.
- **S2 Bloqueo por PIN sin ráfagas.** El intento se reserva de forma atómica antes de comparar el PIN, de modo que N peticiones simultáneas no consiguen más de `MAX_PIN_ATTEMPTS` comparaciones por ventana de bloqueo. Un PIN correcto reinicia el contador. Un bloqueo vencido se limpia. `lockedUntil` queda en ahora + `PIN_LOCK_MS` (tolerancia de unos segundos).
- **S3 Cliente web robusto.** El interceptor de `401` decide por `code` (`SESSION_REQUIRED` → desconectar negocio; otro → cerrar operador), no por el texto del mensaje. El refresco de `/api/tenants/me` en el shell ignora la respuesta si el negocio de la sesión cambió mientras viajaba la petición.
- **S4 Pedidos coherentes con la caja.** `POST /api/orders/:id/items`: primero resuelve el pedido (`404` si no existe o es de otro negocio, `409` si no admite ítems) y recién después valida productos; además responde `409` si el turno del pedido ya está cerrado. Cerrar un turno con pedidos `open` o `pending` responde `409` con la cantidad de pedidos pendientes (decisión del orquestador; ajustable).
- **S5 Plan coherente.** `requirePlan` responde `401` (`SESSION_REQUIRED`) si el negocio de la sesión no existe, igual que `/api/tenants/me`.
- **S6 Tests faltantes.** PATCH de categorías (otro negocio → `404`, nombre repetido → `409`, `sortOrder` se conserva en una edición parcial); pedidos `pending` aceptan ítems y `cancelled` → `409`; producto no disponible en `/items` → `400` sin cambiar total ni ítems; `/api/tables` sin operador → `401`; sesión vencida → `401` y se borra.

Fuera de alcance: rollback de la migración `completed` → `paid` (se documenta: desplegar API y migración juntas).

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S1, S2, S3, S6 (sesión) | Endurecer sesión, PIN y cliente web. Risk: item 2 (seguridad) | delegado (Sonnet), paralelo con T2 | ✅ hecho y verificado | `890f4a7` |
| T2 | S4, S5, S6 (pedidos, catálogo, planes) | Pedidos vs. caja, plan sin negocio, tests faltantes. Risk: item 4 (concurrencia) | delegado (Sonnet), paralelo con T1 | ✅ hecho y verificado | `8b684ba` |
| T3 | todos | Verificación independiente y suite completa | delegado (Haiku) | ✅ S1–S6 cumplen, sin blockers | — |

Ruta: T1 y T2 son unidades independientes con superficies disjuntas y varios minutos de trabajo cada una → writer trigger (a), paralelo. Cada una usa su propia base de tests para no pisarse (`tano_test_t1`, `tano_test_t2`).

## Log

- **L1 (2026-12-10, usuario):** "sigamos con las correcciones de la revisión"
- **L2 (2026-12-10, usuario):** "Opus -> orquestador / Sonnet -> desarrollador / Haiku -> tester"
- **L3 (2026-12-10):** T1 hecho (`890f4a7`). RED: 9 de 11 tests nuevos fallaban (ráfaga con más de 5 respuestas 401, negocio cancelado o perfil inactivo con 200, faltaba `code`). GREEN: 56/56 en su base. El test "negocio ausente en `/me`" no se puede alcanzar por HTTP, porque borrar el negocio borra sus sesiones en cascada; el código de esa rama quedó igual.
- **L4 (2026-12-10):** T2 hecho (`8b684ba`). RED: 5 tests fallaban (turno cerrado 201→409, pedido ausente 400→404, cierre de caja con pedido abierto 200→409, plan sin negocio sin `code`). GREEN: 56/56. Control de unión: cada desarrollador tocó solo sus superficies y la suite combinada da 56/56, con `tsc` OK en api y web. Se lanzó T3 (Haiku).
- **L5 (2026-12-10):** T3 (Haiku): S1–S6 cumplen, sin blockers; 56/56 y `tsc` OK. Notas para más adelante:
  - El cierre de turno cuenta los pedidos abiertos y cierra en pasos separados. Hoy no hay carrera posible porque ningún endpoint crea pedidos `open` (la venta nace `paid`). Regla para MVP4: crear un pedido abierto y cerrar el turno deben bloquear la misma fila del turno (`SELECT ... FOR UPDATE`) dentro de una transacción.
  - Un PIN correcto limpia el bloqueo sin condición, aunque otra reserva lo haya bloqueado mientras tanto; nunca supera 5 comparaciones.
  - Ningún test ejercita la guarda de turno abierto dentro del `updateMany`, porque la validación previa lo corta antes.
  - La web no tiene runner de tests; S3 se verificó con `tsc` y leyendo el código.
