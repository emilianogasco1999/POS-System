# MVP3 — Mercado Pago QR

Objetivo: cobro con QR dinámico de Mercado Pago por el monto exacto de la venta, con confirmación automática (`planning.md` §7, HU-3.1 y HU-3.2), usando la API de Orders y el access token que pega cada negocio.
Rama: `feat/mvp3-mercadopago-qr` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` (`shared`, `api`, `web`) · Roles: Opus orquesta, Sonnet desarrolla, Haiku prueba.

## Specs

- **S1 (HU-3.1) Vincular Mercado Pago.** Criterios de `planning.md`:
  1. "Dadas credenciales válidas, cuando las guardo, entonces el medio "QR Mercado Pago" queda habilitado en el POS."
  2. "Dadas las credenciales guardadas, cuando consulto la configuración, entonces no se muestran completas."
  Decisión del usuario (L2): "token pegado". El negocio pega su access token (`APP_USR-...`) y, opcionalmente, el secret del webhook. Tano valida el token contra Mercado Pago antes de guardarlo y lo guarda cifrado (AES-256-GCM, clave `MP_CREDENTIALS_KEY`). Nunca lo devuelve: solo los últimos 4 caracteres. Se puede desvincular. Permiso: `settings.business`.
- **S2 (HU-3.2) Cobro con QR por monto.** Criterios de `planning.md`:
  1. "Dada una venta de $8.500, cuando elijo "QR Mercado Pago", entonces se muestra un QR por $8.500."
  2. "Dado que el cliente paga, cuando Mercado Pago notifica el pago aprobado, entonces la venta pasa a `paid` sola y se ofrece imprimir el ticket."
  3. "Dado un pago que no llega, cuando cancelo el intento, entonces puedo cobrar con otro medio y el intento queda `cancelled`."
  4. "Dada la misma notificación recibida dos veces, cuando se procesa, entonces la venta no se cobra dos veces."
  Diseño (orquestador, según la investigación de L3):
  - API de Orders (`POST /v1/orders`, `type: "qr"`, `mode: "dynamic"`, `X-Idempotency-Key`). El QR se dibuja en la web a partir de `qr_data` y vence a los 10 minutos.
  - Doble vía de confirmación: mientras el QR está en pantalla, el POS consulta el intento cada 3 s y la API pregunta a Mercado Pago (`GET /v1/orders/{id}`). El webhook (`order.processed`, firma `x-signature` validada si hay secret) es la segunda vía. Las dos actualizan con un UPDATE condicional, así una notificación repetida no cobra dos veces.
  - La venta con QR se crea `open` y pasa a `paid` cuando se aprueba el pago. Mientras está abierta, el cierre de turno la bloquea (`409 OPEN_ORDERS`), igual que con los pedidos web.
  - Toda llamada a Mercado Pago pasa por un puerto (`PaymentGateway`). En los tests se usa un fake, nunca la red.

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S1 | Cifrado de credenciales, puerto y adaptador de Mercado Pago, vinculación y desvinculación (API), sección Mercado Pago en `/settings`. Risk: item 2 (credenciales) | delegado (Sonnet) | ✅ hecho | `d39f53a`, `c8ddbe2` |
| T2 | S2 | API de cobro con QR: intentos de pago, consulta de estado, cancelación, cobro de ventas abiertas con otro medio, webhook idempotente. Risk: item 2, item 4 | delegado (Sonnet), paralelo con T3, después de T1 | ✅ hecho | `e36a6f6`, `c484c04` |
| T3 | S1.1, S2 | Web: medio "QR Mercado Pago" en el POS, modal con el QR, consulta cada 3 s, cancelar e imprimir | delegado (Sonnet), paralelo con T2, después de T1 | ✅ hecho | `5f7d258`, `c484c04` |
| T4 | S1–S2 | Verificación independiente y prueba en navegador | delegado (Haiku) | ✅ con mock; falta la prueba real en sandbox | — |

Ruta: T1 primero (T2 y T3 dependen del adaptador y del contrato), después T2 ∥ T3 con superficies disjuntas. Cada desarrollador usa su propia base de tests.

## Log

- **L1 (2026-12-11, usuario):** "pusheemos la rama, hagamos pr y realicemos squash a main. Luego avancemos con mvp3"
- **L2 (2026-12-11, usuario):** "perfecto, si bien la mejor solucion es OAuth para este desarrollo rapido usaremos token pegado (tu recomendacion)"
- **L3 (2026-12-11):** Investigación de la documentación oficial de Mercado Pago:
  - Recomiendan la API de Orders; la API "QR modelo dinámico" figura como legacy.
  - La respuesta devuelve `qr_data` (texto EMVCo) y no una imagen.
  - Hacen falta una sucursal y una caja de Mercado Pago (`external_pos_id`).
  - El webhook se configura en el panel de la app: no existe `notification_url` por orden. La firma es HMAC-SHA256 del manifiesto `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
  - El intento se cancela con `POST /v1/orders/{id}/cancel`, solo si está en estado `created`.
  - Para pruebas no hay simulador de pago: se escanea con la app logueada como comprador de prueba.
  - OAuth queda en el roadmap.
- **L4 (2026-12-11):** MVP2 mergeado a `main` como squash (`1ff26f1`, PR #1).
- **L5 (2026-12-11):** T1 (`d39f53a`): vinculación con token cifrado AES-256-GCM, puerto `PaymentGateway`, adaptador HTTP y registro con fake. Suite en 147/147. `c8ddbe2` agrega `mp_qr` a los enums y las etiquetas compartidas. T3 (`5f7d258`): POS y bandeja con el modal del QR. T2 (`e36a6f6`): cobro con QR, consulta, cancelación, cobro con otro medio y webhook con firma. Suite en 182/182.
- **L6 (2026-12-11):** verificación de T4 (Haiku). S1 cumple; S2 parcial, con tres bloqueantes de dinero:
  - D1: el cobro manual seguía aunque fallara la cancelación del QR.
  - D2: anular dejaba vivo el QR.
  - D3: agregar ítems dejaba el QR con el monto viejo.
  También salieron no bloqueantes: D4 (dos QR concurrentes), D5 (vencimiento local sin consultar a Mercado Pago), D6 (sin consulta con el modal cerrado) y D7 (webhook sin límite). La prueba en navegador contra un Mercado Pago simulado local, que vive en el scratchpad y no en el repo, sumó E1 ("Ver QR" deja de consultar) y E2 (Reportes no muestra `mp_qr`).
- **L7 (2026-12-11):** un solo lote de corrección en `c484c04`. RED con 11 tests, GREEN con 195/195:
  - Se cancela en Mercado Pago antes de cobrar con otro medio o anular. Si ya se pagó, se aprueba y responde `409 PAYMENT_ALREADY_APPROVED`; si la cancelación falla, responde `503 MP_CANCEL_FAILED`.
  - Agregar ítems con un QR pendiente responde `409 PAYMENT_IN_PROGRESS`.
  - Se toma `FOR UPDATE` sobre la orden al crear el QR.
  - Se agrega `payments.needs_review`.
  - El vencimiento se confirma con Mercado Pago antes de marcarse.
  - El POS consulta el pago desde la página.
  - Se agrega `webhookLimiter`.
  - Los mensajes quedan en castellano y Reportes recorre todos los medios.
  Recheck (Haiku): D1, D2 y D3 corregidos con tests; E1/D6 y E2 bien en el navegador. Una aprobación por polling tardó unos 20 s, cuando lo esperado eran 3 a 6 s; queda para revisar en la prueba real.
- **L8 (2026-12-11):** notas para producción:
  - Si cambia `MP_CREDENTIALS_KEY`, los tokens guardados dejan de descifrarse y cada negocio tiene que volver a vincularse. Hay que documentarlo y decidir si se agrega rotación.
  - Pendiente: prueba real en el sandbox de Mercado Pago, con el token del vendedor de prueba pegado en Configuración y el pago escaneando con el comprador de prueba. Sirve para confirmar el cuerpo real de `/v1/orders`, la sucursal y la caja (`street_name` y `fixed_amount`), y qué pasa si se paga después de cancelar.
- **L9 (2026-12-11, usuario):** "No podemos hacer pruebas reales de momento. Las pruebas quedan pendiente, avancemos como veniamos trabajando". La prueba real en el sandbox de Mercado Pago queda pendiente (ver L8) y MVP3 se mergea validado con tests y con el Mercado Pago simulado.
