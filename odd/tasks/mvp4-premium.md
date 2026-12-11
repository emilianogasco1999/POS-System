# MVP4 — Premium

Objetivo: mesas y cuentas abiertas, mover consumos y dividir la cuenta, y comandas por estación (`planning.md` §8, HU-4.1 a HU-4.3), solo para el plan Premium.
Rama: `feat/mvp4-premium` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` (`shared`, `api`, `web`) · Roles: Opus orquesta, Sonnet desarrolla, Haiku prueba.

## Specs

- **S1 (HU-4.1) Mesas y cuentas abiertas.** Criterios de `planning.md`:
  1. "Dada una mesa libre, cuando la abro y agrego ítems, entonces la mesa queda ocupada con un pedido `open`."
  2. "Dada una mesa ocupada, cuando la cobro, entonces el pedido pasa a `paid` y la mesa se libera."
  3. "Dado el mapa de mesas, cuando lo abro, entonces distingo libres y ocupadas a simple vista."
  Incluye "abrir una mesa o cuenta con nombre": una cuenta abierta sin mesa, identificada por un nombre.
- **S2 (HU-4.2) Mover consumos y dividir cuenta.** Criterios de `planning.md`:
  1. "Dados ítems de la mesa 3, cuando los muevo a la mesa 5, entonces los totales de ambas se actualizan."
  2. "Dada una cuenta de $30.000, cuando la divido en 3 partes iguales, entonces se generan 3 cobros de $10.000."
- **S3 (HU-4.3) Comandas por estación.** Criterios de `planning.md`:
  1. "Dado un pedido con una cerveza y una hamburguesa, cuando se envía, entonces la cerveza aparece en la pantalla de barra y la hamburguesa en la de cocina."
  2. "Dado un ítem en preparación, cuando lo marco listo, entonces el mozo lo ve como listo para llevar."
  3. "Dada la pantalla de comandas, cuando la miro, entonces cada comanda muestra mesa o cliente, ítems, notas y tiempo de espera."

**Decisiones de diseño (orquestador; supuestos marcados):**
- Una mesa o cuenta abierta es un pedido `open` del canal `pos`, con `tableId` o con `accountName`. Nace sin caja ni turno. Al cobrar se le asigna la caja con turno abierto que elige el cajero, igual que al aceptar un pedido web (`product.md` §6.6 punto 5: "la venta queda asociada al turno de caja abierto"). Por eso las mesas abiertas no bloquean el cierre de un turno.
- Cada mesa tiene como máximo un pedido abierto, garantizado por un índice único parcial.
- La configuración de mesas (alta, nombre, zona y orden) usa el permiso `settings.business`. Para operar: `tables.open`, `tables.move`, `tables.split` y `tables.charge`. Para comandas: `kds.bar`, `kds.kitchen` y `kds.ready`. Todo detrás de `requirePlan('premium')`.
- Cada ítem guarda su estación y su estado de preparación (`pending` → `ready` → `delivered`). Supuesto: también se envían a comandas los ítems de ventas de mostrador.
- Dividir la cuenta en N partes iguales crea N partes con importe fijo. El último centavo se ajusta en la última parte. Cada parte se cobra con su medio de pago y el pedido pasa a `paid` cuando se cobra la última. El reporte del día y el efectivo esperado del turno suman los cobros por parte.

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S1 + modelo | Modelo completo de MVP4 (mesas, pedido con mesa o cuenta, estación y estado de preparación por ítem, partes de cobro) y su migración; ABM de mesas; mapa; abrir mesa o cuenta; cobrar con asignación de caja y turno; páginas web de mesas. Risk: item 1, item 4 | delegado (Sonnet) | ✅ hecho | `603eb59` |
| T2 | S3 | Comandas: API por estación, marcar listo y entregado; pantallas de barra y cocina con polling; el mozo ve "listo para llevar". Risk: none | delegado (Sonnet), paralelo con T3, después de T1 | ✅ hecho | `8c484de` |
| T3 | S2 | Mover ítems entre mesas, dividir en partes iguales, cobro por parte; reporte y cierre de turno con partes. Risk: item 1, item 4 | delegado (Sonnet), paralelo con T2, después de T1 | ✅ hecho | `5348811`, `0357f50` |
| T4 | S1–S3 | Verificación independiente y prueba en navegador | delegado (Haiku) | ✅ S1–S3 cumplen, sin blockers; navegador OK | `0357f50` |

Ruta: T1 primero porque es dueño del esquema; después T2 ∥ T3, con superficies disjuntas y bases de tests separadas.

## Log

- **L1 (2026-12-11, usuario):** "No podemos hacer pruebas reales de momento. Las pruebas quedan pendiente, avancemos como veniamos trabajando"
- **L2 (2026-12-11):** MVP3 mergeado a `main` como squash (`6b33f32`, PR #2). La prueba real en el sandbox de Mercado Pago queda pendiente. Se arranca MVP4 según `planning.md` §8.
- Corrección post-verificación: una cuenta dividida con partes cobradas no se asocia a ningún turno hasta cobrar la última parte (queda en el turno de esa parte); el reporte del día suma cada parte cobrada por su `paidAt` y cuenta el pedido una sola vez, el día en que se cobra la última parte (el ticket promedio es ventas / pedidos completados). El backfill de la migración deja `pending` los ítems de pedidos web aún `pending`.
- **L10 (2026-12-11):** Implementación de T1 a T3.
  - T1 (`603eb59`): 219/219.
  - T2 (`8c484de`): RED 13/13 con el montaje desactivado; GREEN 232/232.
  - T3 (`5348811`): los tests se escribieron después del código, así que no hubo RED. Es un desvío del test-first, compensado con la verificación independiente.
  - El orquestador conectó `ensureNoSplits` en `/items` con su RED (201 → 409 `SPLIT_IN_PROGRESS`) y el botón "Entregado" del panel. Suite en 258/258.
- **L11 (2026-12-11):** Verificación de T4 (Haiku): S1.1–S3.3 cumplen, sin blockers. El navegador da OK en mesas, comandas, mover, dividir y cobrar, sin errores de consola. Corregidos en `0357f50` (261/261):
  - El backfill deja `pending` los ítems de pedidos web no aceptados.
  - El reporte cuenta las partes cobradas por `paidAt`; el pedido entra una sola vez, cuando se cobra la última parte.
  - El efectivo recibido se revalida dentro de la transacción (RED observado).
  - La cuenta dividida toma caja y turno recién con la última parte, así que ya no bloquea el cierre.
  - Se agrega "Anular cuenta" en el panel.
