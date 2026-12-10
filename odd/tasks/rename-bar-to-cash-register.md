# Renombre de `Bar` a `CashRegister`

Objetivo: renombrar `Bar` → `CashRegister` en la base de datos, `@tano/shared`, `@tano/api`, `@tano/web`, tests y documentación sin pérdida de datos.
Rama: `refactor/cash-register` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` (`shared`, `api`, `web`) · Roles: Carbon orquestador, Hydrogen desarrollo y pruebas.

## Specs

- **S1 (DB y Prisma):** Renombrar `bars` → `cash_registers`, `tenants.max_bars` → `tenants.max_cash_registers`, `cash_shifts.bar_id` → `cash_shifts.cash_register_id` y `orders.bar_id` → `orders.cash_register_id` mediante una migración SQL en el lugar que conserve todas las filas, IDs, FKs, índices y secuencias existentes, con cero drift en el schema de Prisma. Mantener `ProductStation.bar` y `UserRole.barra` intactos.
- **S2 (Shared y API):** Reemplazar `bar.schema` (`createBarSchema`/`updateBarSchema`) en `@tano/shared` por `cash-register.schema` (`createCashRegisterSchema`/`updateCashRegisterSchema`), renombrar `barId` → `cashRegisterId` en `openCashShiftSchema` y `createOrderSchema`. Reemplazar `/api/bars` por `/api/cash-registers` (`GET /`, `POST /` aplicando `maxCashRegisters` con `403`, `PATCH /:id` aislado por negocio); `/api/bars` responde `404`. Devolver `maxCashRegisters` en `/api/tenants/login` y `/api/tenants/me`, y la relación `cashRegister` en `/api/cash-shifts/open` y `/api/orders`.
- **S3 (Web):** Reemplazar la página `/bars` por `/cash-registers` (y `features/bars` → `features/cash-registers`), renombrar `maxBars` → `maxCashRegisters` y `barId`/`barName` → `cashRegisterId`/`cashRegisterName` en `pos.store.ts` (con `version: 1` y `migrate` en Zustand `persist` descartando un `shift` viejo sin `cashRegisterId`), y actualizar `pos-shell.tsx`, `login/page.tsx`, `pos/page.tsx` y `thermal-receipt.tsx`.
- **S4 (Docs):** Actualizar `product.md` (glosario `Bar` → `CashRegister` y cerrar la decisión abierta #1), `architecture.md` (endpoints, diagrama ER actual, árbol del monorepo y nota del esquema objetivo), y `apps/web/.design/README.md` + `apps/web/.design/components-map.md`.

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S1–S4 | Renombrar `Bar` → `CashRegister` de punta a punta con migración que conserva datos y tests. Risk: item 1 (migración de datos), item 3 (contrato shared/API) | inline (Hydrogen) | ✅ hecho | `86b1acd` |
| T2 | S1–S4 | Verificación independiente de preservación de datos en migración, drift de schema, contratos API y verificación de tipos | delegado (Hydrogen verifier) | ✅ S1–S4 cumplen, sin blockers | — |

## Log

- **L1 (2026-12-10, usuario):** "renombremos bar a cashregister"
- **L2 (2026-12-10):** T1 hecho. RED: 6/6 tests nuevos en `apps/api/test/cash-registers.test.ts` fallaban (`/api/bars` respondía `200`, `/api/cash-registers` `404`, `maxCashRegisters` `undefined`, `/api/cash-shifts/open` rechazaba `cashRegisterId` con `400`). Migración `20261210230000_rename_bar_to_cash_register` aplicada en `tano` y `tano_test` sin pérdida de datos; `prisma migrate diff` sin diferencias. GREEN: 62/62 tests en Vitest (8 archivos), `tsc --noEmit` OK en `shared`, `api` y `web`, `pnpm --filter @tano/shared build` OK. Se lanza verificador independiente T2 (Hydrogen).
- **L3 (2026-12-10):** T2 (Hydrogen verifier): S1–S4 cumplen, sin blockers. Prueba aislada en `tano_verify_cr` (migraciones 1..5 + filas de ejemplo + migración 6): filas, IDs, `max_cash_registers`, FKs y secuencia `cash_registers_id_seq` (`id=3`) preservados; `ProductStation.bar` y `UserRole.barra` intactos; `prisma migrate diff` con exit 0; `SHARED_SCHEMAS_OK` y `tsc --noEmit` OK en `shared`, `api` y `web`. Avisos no bloqueantes: `apps/web/app/pos/page.tsx:112` conserva el toast `'Primero abrí un turno en Mesas y Barra'` y `apps/web/.design/README.md:27-28` conserva referencias previas a `/drinks`. Se eliminaron `tano_verify_cr` y `/tmp/tano-verify-cr-ZwNIUr`. Commit `86b1acd`.
