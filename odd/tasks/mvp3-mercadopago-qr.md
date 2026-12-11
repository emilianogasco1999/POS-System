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
| T1 | S1 | Cifrado de credenciales, puerto y adaptador de Mercado Pago, vinculación y desvinculación (API), sección Mercado Pago en `/settings`. Risk: item 2 (credenciales) | delegado (Sonnet) | pendiente | — |
| T2 | S2 | API de cobro con QR: intentos de pago, consulta de estado, cancelación, cobro de ventas abiertas con otro medio, webhook idempotente. Risk: item 2, item 4 | delegado (Sonnet), paralelo con T3, después de T1 | pendiente | — |
| T3 | S1.1, S2 | Web: medio "QR Mercado Pago" en el POS, modal con el QR, consulta cada 3 s, cancelar e imprimir | delegado (Sonnet), paralelo con T2, después de T1 | pendiente | — |
| T4 | S1–S2 | Verificación independiente y prueba en navegador | delegado (Haiku) | pendiente | — |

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
