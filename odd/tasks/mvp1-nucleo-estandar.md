# MVP1 — Núcleo Estándar

Objetivo: MVP1 — Núcleo Estándar (`HU-1.1` a `HU-1.7`) + tokens de `design.md` §10.2.
Rama: `feat/mvp1-standard-core` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` (`shared`, `api`, `web`) · Roles: Carbon orquestador, Hydrogen desarrollo y pruebas.

## Specs

- **S1 (HU-1.5):** Roles base (`Administrador` `isSystem=true` no editable, `Encargado`, `Cajero`, `Mozo`, `Barra`, `Cocina`) precargados en todo negocio nuevo y migrados sin pérdida de datos (`admin` → `Administrador`, `barra` → `Cajero`); permisos editables por rol (`403 PERMISSION_REQUIRED` en API); autorización de acciones sensibles con PIN de otro usuario con permiso (`authorizedById` registrado y bloqueo atómico tras 5 fallos).
- **S2 (HU-1.1):** Venta por mostrador con nota opcional por ítem (`OrderItem.note`), turno abierto obligatorio, número de ticket correlativo por negocio y snapshot de nombre/precio.
- **S3 (HU-1.2):** Cobro en efectivo mostrando vuelto exacto y botón de confirmación deshabilitado cuando `cashReceived < total`.
- **S4 (HU-1.6 + anulación HU-1.5 AC2/AC4):** Ticket térmico 80 mm con nombre real del negocio, número, fecha, ítems con su nota debajo, total, medio de pago (recibido/vuelto en efectivo) y leyenda `"Documento no válido como factura"`, sin cortar ni mostrar interfaz al imprimir; reimpresión y anulación de venta (`POST /api/orders/:id/void`) con permiso `orders.void` o PIN supervisor.
- **S5 (HU-1.3 y HU-1.4):** Ingresos y egresos de caja (`CashMovement` con motivo obligatorio → `400` si falta) que ajustan `expectedCash`; apertura y cierre de caja con arqueo ciego (sin permiso `cash.view_expected` la API y la UI ocultan `expectedCash` antes de declarar; al cerrar registra esperado, declarado, diferencia y quién cerró).
- **S6 (HU-1.7):** Reporte del día (`GET /api/reports/daily` y vista `/reports`): total vendido, cantidad de ventas, ticket promedio, total por medio de pago y top 10 productos más vendidos, excluyendo ventas anuladas (`cancelled`).
- **S7 (Diseño y docs):** `Inter_Tight` en `apps/web/app/layout.tsx`, `--primary-hover` en `apps/web/app/globals.css`, y actualización de `architecture.md` y `design.md` §10.2.

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S1 | Roles, permisos editables, migración de perfiles y autorización por PIN. Risk: item 1, item 2 | inline (Hydrogen) | ✅ hecho | `fd71565` |
| T2 | S2, S3, S4, S7 | Notas por ítem, bloqueo de cobro efectivo insuficiente, anulación de venta con PIN, ticket 80 mm y tokens de diseño. Risk: item 1, item 2 | inline (Hydrogen) | ✅ hecho | `1211653` |
| T3 | S5 | Movimientos de caja (ingresos/egresos) y cierre con arqueo ciego. Risk: item 1, item 2 | inline (Hydrogen) | ✅ hecho | `fbe68b4` |
| T4 | S6, S7 | Reporte del día en API y web + actualización de documentación. Risk: none | inline (Hydrogen) | ✅ hecho | `b6bf21c` |
| T5 | S1–S7 | Verificación independiente de la feature completa | delegado (Hydrogen verifier) | ✅ S1–S7 cumplen, sin blockers | `97d0256` (fix S4/S6) |

## Log

- **L1 (2026-12-10, usuario):** "si, actualicemos main para que quede al dia, borremos refactor/cash-register y avancemos ccon lo demas"
- **L2 (2026-12-10):** T1 hecho (`fd71565`). RED: 2/2 en `permissions.domain.test.ts` (módulo ausente) y 5/5 en `roles-permissions.test.ts` (404 en `/api/roles` y `/api/profiles/authorize-pin`). Migración `20261211000000_roles_and_permissions` aplicada sin pérdida de datos; `prisma migrate diff` sin diferencias. GREEN: 69/69 tests (10 archivos), `tsc --noEmit` OK en `shared`, `api` y `web`, UI `/roles` + `PinOverrideDialog` implementada siguiendo Modern Web Guidance. Se inicia T2.
- **L3 (2026-12-10):** T2 hecho (`1211653`). RED: `order.domain.test.ts` falló por módulo ausente y 2/2 en `orders-mvp1.test.ts` (`note` devolvía `null` y `/void` devolvía `404`). Migración `20261211010000_order_notes_and_void` aplicada sin drift. GREEN: 73/73 tests (12 archivos), `tsc --noEmit` OK en `shared`, `api` y `web`; web actualizada con `Inter_Tight`, `--primary-hover`, notas por ítem, bloqueo por efectivo insuficiente, modal de ventas recientes (reimprimir/anular con `PinOverrideDialog`) y ticket con `businessName` y notas. Se inicia T3.
- **L4 (2026-12-10):** T3 hecho (`fbe68b4`). RED: `cash-shift.domain.test.ts` falló por módulo ausente y `cash-shifts-mvp1.test.ts` recibió `404` en `/movements`. Migración `20261211020000_cash_movements` aplicada sin drift. GREEN: 76/76 tests (14 archivos), `tsc --noEmit` OK en `shared`, `api` y `web`; web `/cash-registers` actualizada con modales de movimientos de caja y cierre con arqueo ciego. Se inicia T4.
- **L5 (2026-12-10):** T4 hecho (`b6bf21c`). RED: `daily-report.domain.test.ts` falló por módulo ausente y `reports.test.ts` recibió `404` en `/api/reports/daily`. GREEN: 79/79 tests (16 archivos), `tsc --noEmit` OK en `shared`, `api` y `web`; vista `/reports` y actualización de `architecture.md` y `design.md` §10.2 completadas. Se lanza verificador independiente T5 (Hydrogen).
- **L6 (2026-12-10):** T5 (Hydrogen verifier): detectó bloqueante en `S4` (`ThermalReceipt` imprimible dentro de `<ResponsiveDialog>` con `transform`/`overflow` recortaba el ticket 80mm) y aviso en `S6` (fechas imposibles como `2026-02-31`). Corregidos en `97d0256` (portal a `document.body` `#thermal-receipt-print-root` + `@media print` ocultando `body > *:not(#thermal-receipt-print-root)` y validación de calendario UTC en `/api/reports/daily`). Verificación completa: **80/80** tests (16 archivos) en Vitest, `tsc --noEmit` OK en `shared`, `api` y `web`, prueba aislada en `tano_verify_mvp1` (migraciones 1..6 + filas `admin`/`barra` → migraciones 7..9 con preservación de IDs, 6 roles base, 73 permisos y `prisma migrate diff` exit 0), y recheck acotado de Hydrogen confirmando `S4` y `S6` `met`. Se eliminaron `tano_verify_mvp1` y `/tmp/tano-domain-verify.WjffhX`. MVP1 cerrado.

