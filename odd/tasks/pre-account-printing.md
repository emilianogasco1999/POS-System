# [T-11] Pre-cuenta y ticket post-cobro (58mm/80mm)

Objective: imprimir la pre-cuenta de una mesa/cuenta desde `/tables` (cajero y mozo) y un ticket post-cobro con medio de pago y vuelto, en papel térmico 58 mm u 80 mm, con la leyenda "NO VÁLIDO COMO FACTURA".
Branch: `feat/pre-account-printing` (from `develop`) · Delivery: ask-on-risk · Runner: Vitest (`apps/api`), `pnpm typecheck`, browser print emulation (sin impresora física).

## Specs

- **S1 Pre-cuenta en `/tables`.** Botón "Imprimir pre-cuenta" en el panel de mesa/cuenta abierta (visible para quien tenga alguno de `tables.open|move|split|charge`). Muestra: nombre del local, fecha/hora, mesa o cuenta, número de ticket, detalle de ítems, total, SIN medio de pago, y la leyenda "NO VÁLIDO COMO FACTURA". Cubre "Caja" porque el cajero ve y cobra las mesas desde esa pantalla. No hay pre-cuenta del carrito de mostrador (`/pos`).
- **S2 Cuenta dividida.** "Cada cuenta dividida debe ser una pre-cuenta": una por parte (no se imprime la cuenta entera cuando está dividida). Las partes por persona listan sus ítems (fracciones); el total de la parte es el monto guardado.
- **S3 Ticket post-cobro.** Incluye todo lo anterior más el medio de pago y vuelto si corresponde, y "NO VÁLIDO COMO FACTURA". Se ofrece al terminar un cobro en `/tables` (cuenta entera o cada parte) y se mantiene en `/pos`.
- **S4 Ancho de papel 58/80 mm por dispositivo.** Se guarda en `localStorage` del dispositivo, sin migración. Ningún texto ni precio se corta en 58 ni en 80 mm.
- **S5 Registro de impresiones.** "Si debería registrarlas": cada impresión de pre-cuenta queda guardada (orden, parte si aplica, quién, cuándo, total e ítems del momento, ancho). Reimprimir crea otra fila.
- **Fuera de alcance (acordado):** propina sugerida, datos del cliente, pre-cuenta del carrito de mostrador.

- **S6 Nombre en la interfaz (decidido).** "Pre-cuenta" se reemplaza por "cuenta": botón "Imprimir cuenta" (por parte en cuentas divididas) y título impreso "CUENTA A PAGAR". El ticket posterior al cobro sigue llamándose "ticket". Los nombres internos (`pre_account`, `PreAccountPrint`, endpoint `pre-account-prints`) no cambian. El criterio de Linear dice literalmente "Imprimir pre-cuenta": se avisa en el PR.

## Tasks

- T1 S5 API: modelo `PreAccountPrint` + migración aditiva + `POST /api/tables/orders/:orderId/pre-account-prints` + tests — inline — done (API 453/453, commit 4c26e56)
- T2 S4 web: store de ancho por dispositivo + `ThermalReceipt` (kinds `pre_account`/`receipt`, 58/80, sin truncado) + CSS de impresión — inline — done
- T3 S1/S2/S3 web: botones y diálogos en `/tables` (panel, división, post-cobro) — inline — done
- T4 verificación con impresión emulada 58/80 + docs — inline — done (ver Verificación)

## Log

- L1 (2026-12-21) user: "[T-11] Impresión de pre-cuenta y ticket post-cobro (58mm/80mm) ... Botón 'Imprimir pre-cuenta' disponible antes de confirmar el cobro en Mesas y en Caja ... leyenda visible 'NO VÁLIDO COMO FACTURA' ... no corta texto ni precios en anchos de 58mm ni de 80mm."
- L2 (2026-12-21) user: "Sí, guardalo por dispositivo." / "Propina sugerida y datos del cliente ... Quedan afuera. - Caja debe llevar precuenta - Cada cuenta dividida debe ser una pre-cuenta - Si deberia registrarlas." / "El cajero ve las mesas y las cobra desde su pantalla" / "Con la de /tables alcanza para cubrir a Caja" / "Sí, arrancá con la implementación"
- Note: el rol Cajero por defecto no trae `tables.*`; el bar del usuario lo tiene ajustado. No se cambia aquí.

## Verificación

- API: `pre-account-prints.test.ts` 8 tests; suite completa 453/453; `tsc` limpio (api, web).
- Browser (Playwright, impresión emulada): pre-cuenta de cuenta entera y por parte (cuenta dividida en 2), ticket post-cobro de cuenta entera y de cada parte (efectivo con vuelto, tarjeta), `/pos` sin regresión; con el viewport al ancho del papel (58 mm / 80 mm) y media `print`, ningún elemento del ticket desborda (contenido 48 mm y 72 mm). Total de $ 621.500,00 con nombres y notas largas sin cortes.
- Bug hallado por la prueba y corregido: `window.print` se disparaba varias veces por render (dependencia inestable del efecto).
- NO verificado (sin impresora térmica): márgenes reales del driver, corte automático, nitidez a 203 dpi, que el sistema ofrezca 58 mm como tamaño de papel, y que el `@page size` dinámico sea respetado por cada navegador/driver.
- Dato aparte: el rol Cajero por defecto no trae `tables.*`.
- L3 (2026-12-21) user: "Antes de realziar un push necesito que refinemos el nombre 'pre-cuenta', siento que es demasiado tecnico ... Sí, aplicá ese nombre y hacé el push"
