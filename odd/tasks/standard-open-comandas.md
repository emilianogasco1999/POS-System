# Comandas abiertas en el plan Estándar

Objetivo: que el plan Estándar tenga comandas (abiertas hasta el cobro) creadas por el cajero, sin estado por ítem; Premium conserva estado por producto, pantallas barra/cocina, mesas y dividir cuenta.
Branch: feat/standard-open-comandas (desde develop). Delivery: ask-on-risk. Test runner: vitest (apps/api), `npx tsc --noEmit` (api, web).

## Specs

- S1. "la caja o cajero solo tenga acceso para crear comandas" — el cajero crea una comanda abierta (sin cobrar) desde la Caja, en cualquier plan.
- S2. "Texto libre alcanza, el cajero escribe "Mesa 4" o el nombre" — la comanda lleva un nombre libre obligatorio (reusa `customerName`, máx. 80).
- S3. "cuando se cobra la comanda pasa a un estado pagado" — cobrar una comanda abierta la pasa a `paid` con el medio de pago elegido (reusa `POST /api/orders/:id/charge`).
- S4. "No es necesario que los productos o items de la comanda tengan estado" — en Estándar la UI no muestra estado por ítem; el estado es de la comanda (abierta / pagada).
- S5. "este guarda el ticket o cuenta hasta que se cobre" — la Caja lista las comandas abiertas del cajero para encontrarlas, agregarles ítems, cobrarlas o anularlas.
- S6. "Tampoco debemos perder el hilo de las ventajas del plan premium" — Premium mantiene mesas, dividir cuenta, mover consumos, estado por ítem y pantallas de barra y cocina; nada de eso se abre en Estándar.
- S7. (supuesto, decisión mía) La comanda queda atada al turno donde se creó; cerrar el turno se bloquea con `OPEN_ORDERS` mientras haya comandas abiertas (regla existente).
- S8. "necesito que pruebes como funcionan los pedidos webs en estos casos" — comparar flujos Estándar vs Premium, incluidos pedidos web, con pruebas de integración.

## Tasks

- [x] T1 (S1,S2,S3) API: `POST /api/orders` acepta `deferPayment` (orden `open`, nombre obligatorio); `GET /api/orders?status=open`. Route: inline. RED: 5/6 fallaban; GREEN: 6/6 (`open-comandas.test.ts`).
- [x] T2 (S1,S4,S5,S6) Web: botón "Guardar comanda" y diálogo "Comandas abiertas" (listar, agregar, cobrar, anular) en la Caja de Estándar. Route: inline. `tsc` y eslint limpios en lo tocado; falta verlo en el navegador.
- [x] T3 (S8) Pruebas de integración comparativas Estándar vs Premium (venta contado, comanda abierta, mesa, pedido web). Route: inline. `plan-comparison.test.ts`: 12/12; suite API 474/474.
- [x] T4 (S8) Prueba manual en el navegador con un tenant Estándar y uno Premium (Caja, comandas, pedido web). Hecha sobre una base aparte (`tano_e2e`, API :4100, web :3100), ya desmontada.

## Log

- L1 (2026-12-21, usuario): "vamos a realizar un nuevo trabajo, este trabajo necesita un analisis mas profundo. Actualmente tenemos 2 planes disponibles estandar y premium. Con el plan premium podemos crear comandas que son redirigidas al sector que corresponde (barra y cocina), aqui las comandas tienen estados. Para el plan estandar no sucede lo mismo, no tenemos barra ni cocina y no podemos crear comandas. Necesito que ajustemos para que en el plan estandar si tenga comandas. La idea es que cualquiera sea el plan tengamos comandas los cuales pueden tener estados o se pueda hacer un seguimiento de cada producto. Tampoco debemos perder el hilo de las ventajas del plan premium por encima del plan estandar asi que necesito que analisemos esta posible mejora."
- L2 (2026-12-21, usuario): "la idea es que la caja o cajero solo tenga acceso para crear comandas. Un mozo puede cargar los pedidos en papel y le da al cajero para realizar la carga. Esta comanda sera creada por el cajero quien le manda el papel escrito al cocinero, una vez que el pedido sale, el mozo recoge el pedido, le informa al cajero y este guarda el ticket o cuenta hasta que se cobre, cuando se cobra la comanda pasa a un estado pagado. No es necesario que los productos o items de la comanda tengan estado, no asi como el plan premium que cada producto tiene un estado."
- L3 (2026-12-21, usuario): "Texto libre alcanza, el cajero escribe "Mesa 4" o el nombre. Crees que la caja no tiene funcionalidad en este momento? como se cobran las comandas, revisa el flujo"
- L4 (2026-12-21, usuario): "quiero que inicies el trabajo y luego realicemos pruebas para emular flujos de trabajos y ventas tanto desde una cuenta premium como estandar para poder realizar comparativas. Ademas, necesito que pruebes como funcionan los pedidos webs en estos casos"
- L5 (hallazgos): `/api/orders/:id/items` y `/api/orders/:id/charge` no están detrás de `requirePlan`; solo `/api/tables` y `/api/kds`. `POST /api/orders` siempre nace `paid` (salvo `mp_qr`). `chargeOpenOrder` exige turno abierto. Todo ítem ya nace con `station` y `prepStatus: 'pending'` sea cual sea el plan.
- L6 (resultado T3): matriz Estándar vs Premium. Venta contado y comanda abierta→cobrada: iguales en ambos planes. Pantalla barra/cocina y mesas/cuentas: 403 PLAN_REQUIRED en Estándar. Pedido web: pending→open→paid en ambos; `/api/kds/tracking` solo en Premium. Cerrar turno con comanda o pedido web abierto: 409 OPEN_ORDERS en ambos. En Premium una comanda de Caja también aparece en la pantalla de barra (1 ticket).
- L7 (resultado T4, navegador): Estándar: Caja con "Guardar comanda" y diálogo "Comandas abiertas"; Mesa 4 con Pinta IPA + Provoleta ($17.300), segunda ronda con Porrón ($21.500), cobrada con tarjeta, ticket con 3 ítems, orden `paid` en la base. Turno mostrado como #15 (número del tenant). Pedido web aceptado: sin estado por producto. Premium: sin "Guardar comanda", turno #23, pantalla de barra con tickets por mesa/cuenta y "Listo" por ítem, pedido web aceptado con "En preparación" por ítem. Hallazgo: `packages/shared/dist` desactualizado hace que el API descarte `deferPayment` y cobre la venta en silencio; hay que correr `pnpm --filter @tano/shared build`.
