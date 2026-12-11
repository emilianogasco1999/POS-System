# MVP2 — Canales propios

Objetivo: carta QR pública, pedido web enviado por WhatsApp (`wa.me`, sin API ni IA) y bandeja de pedidos entrantes en el POS (`planning.md` §6), más el arreglo del PIN trabado que quedó de MVP0.
Rama: `feat/mvp2-own-channels` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` (`shared`, `api`, `web`) · Roles: Opus orquesta, Sonnet desarrolla, Haiku prueba.

## Specs

- **S0 (deuda de MVP0) PIN que se autorrepara.** Si un perfil queda con `failed_pin_attempts >= 5` y `locked_until` nulo (falló el proceso entre reservar el quinto intento y bloquear), el próximo intento no responde `423` para siempre: lo trata como ventana nueva. Las garantías actuales se mantienen: como máximo 5 comparaciones por ventana, bloqueo de 5 minutos, reinicio con PIN correcto.
- **S1 (HU-2.1) Carta QR pública.** Criterios de `planning.md`:
  1. "Dado un negocio con slug `bar-demo`, cuando abro `/m/bar-demo`, entonces veo sus productos disponibles agrupados por categoría, sin iniciar sesión."
  2. "Dado un producto no disponible, cuando abro la carta, entonces no aparece."
  3. "Dado el panel del negocio, cuando descargo el QR, entonces apunta a la URL de la carta."
  Incluye: `Tenant.slug` (único, generado para los negocios existentes) y `Tenant.whatsappNumber` (opcional), editables desde el panel con el permiso `settings.business`.
- **S2 (HU-2.2) Pedido web enviado por WhatsApp.** Criterios de `planning.md`:
  1. "Dado un carrito con productos, cuando completo nombre, teléfono y modalidad (retiro o delivery con dirección) y confirmo, entonces el pedido se guarda en Tano en estado `pending` **antes** de abrir WhatsApp."
  2. "Dado un pedido guardado, cuando se abre WhatsApp, entonces el mensaje al número del negocio incluye número de pedido, ítems con cantidades y notas, total, modalidad y datos del cliente."
  3. "Dado un delivery sin dirección, cuando intento confirmar, entonces veo un error de validación."
  4. "Dado un negocio sin número de WhatsApp configurado, cuando se abre su carta, entonces se puede ver pero no pedir."
- **S3 (HU-2.3) Pedidos entrantes en el POS.** Criterios de `planning.md`:
  1. "Dado un pedido web nuevo, cuando estoy en el POS, entonces aparece en la bandeja de pedidos entrantes en menos de 15 segundos."
  2. "Dado un pedido pendiente, cuando lo acepto, entonces pasa a `open` y queda listo para cobrar."
  3. "Dado un pedido pendiente, cuando lo rechazo, entonces pasa a `cancelled`."
  Permisos: ver con `web_orders.view`, aceptar o rechazar con `web_orders.decide`. Aceptar asigna el turno abierto de una caja y el cajero que acepta; aceptar y cerrar ese turno no pueden cruzarse (bloqueo de la fila del turno).

**Decisión de diseño (orquestador):** un pedido web nace sin caja, turno ni cajero. `Order.cashRegisterId`, `cashShiftId` y `createdById` pasan a ser opcionales, y se completan al aceptar. Se agregan `channel` (`pos` | `web`), datos del cliente, modalidad (`pickup` | `delivery`), dirección y nota del pedido. Las ventas del POS siguen igual.

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T0 | — | Dependencia `qrcode` en la web (la instala el orquestador) | inline | ✅ hecho | `d272e82` |
| T1 | S0 | PIN que se autorrepara. Risk: item 2 | delegado (Sonnet), paralelo con T2 | ✅ hecho | `fd970e5` |
| T2 | S1 + modelo | Migración (slug, WhatsApp, pedido web), configuración del negocio con QR, carta pública `/m/[slug]`. Risk: item 1 | delegado (Sonnet), paralelo con T1 | ✅ hecho | `968b857` |
| T3 | S2 | Alta pública del pedido web + carrito y envío por WhatsApp. Risk: item 2 (endpoint público) | delegado (Sonnet), paralelo con T4, después de T2 | ✅ hecho | `ff6cf96`, `b5edc10` |
| T4 | S3 | Bandeja de entrantes: API (aceptar/rechazar con bloqueo del turno) y UI con polling. Risk: item 4 | delegado (Sonnet), paralelo con T3, después de T2 | ✅ hecho | `190239b`, `b5edc10` |
| T5 | S0–S3 | Verificación independiente de la feature completa | delegado (Haiku) | ✅ S0–S3 cumplen, sin blockers; prueba en navegador OK | `b5edc10` (D1, D2, D5) |

Ruta: T1 ∥ T2 y luego T3 ∥ T4. Son unidades independientes con superficies disjuntas y varios minutos de trabajo cada una (writer trigger a). T3 y T4 dependen del modelo de T2. Cada desarrollador usa su propia base de tests (`tano_test_<tarea>`).

## Log

- **L1 (2026-12-11, usuario):** "Revisa las tareas realizadas. En principio deberiamos continuar con el MVP2 correspondiente a las conexiones de whatsapp. Controla que todo este en orden y si mi afirmacion es correcta antes de continuar"
- **L2 (2026-12-11):** Control previo: `main` = `origin/main` (`86afca1`) con MVP0, sus correcciones y MVP1. Haiku: `tsc` OK en `shared`, `api` y `web`; 80/80 tests; 9 migraciones al día. MVP2 es "Canales propios" (carta QR, pedido web por WhatsApp, bandeja de entrantes), no solo WhatsApp. El bug del PIN trabado sigue en `pin-verifier.ts`.
- **L3 (2026-12-11, usuario):** "Si por favor" (arrancar MVP2 con el bug del PIN como primera tarea).
- **L4 (2026-12-11):** T1 (`fd970e5`): RED con 2 fallos (423 en lugar de 401/200). Se cambió el enfoque: el quinto intento reserva y bloquea en el mismo UPDATE, así no queda la ventana transitoria que otro pedido concurrente podría tomar como ventana nueva. Los contadores trabados de antes se autorreparan. GREEN: 82/82.
- **L5 (2026-12-11):** T2 (`968b857`): RED 23/25 → GREEN 107/107 en 18 archivos. `migrate diff` vacío. `tsc` OK en shared, api y web. Las FKs opcionales de `Order` quedan con `ON DELETE SET NULL`. El seed fuerza `slug = bar-demo` en el tenant demo; el WhatsApp demo solo se carga al crear el tenant. Se crearon de antemano los stubs `web-order.schema.ts` e `incoming-order.schema.ts` para que T3 y T4 no editen el mismo `index.ts`.
- **L6 (2026-12-11):** T3 (`ff6cf96`): RED 7 → GREEN. T4 (`190239b`): RED 10/10 → GREEN, 126/126 en tres corridas seguidas; la falla intermitente que vio el desarrollador venía de dos procesos escribiendo en la misma base de tests. Endpoints documentados en `architecture.md` (`eeb38e5`).
- **L7 (2026-12-11):** T5 (Haiku): S0–S3 cumplen, sin blockers. Corregidos en `b5edc10` (RED 3 → GREEN 129/129):
  - D1: pedidos web simultáneos chocaban por número de ticket; ahora se reintenta y, si falla, responde `503 ORDER_RETRY`.
  - D2: la lista de ventas del POS ya no muestra pedidos web `pending`.
  - D5: `publicOrderLimiter` de 20 pedidos por IP cada 15 min.
  Quedan anotados sin corregir:
  - D3: falta un CHECK que exija caja, turno y cajero en pedidos `pos` ahora que las FKs son `ON DELETE SET NULL`. No se alcanza desde la API porque no hay borrados.
  - D4: un nombre sin letras ni números genera el slug `-<id>`. Se corrige con una migración nueva.
- **L8 (2026-12-11):** Prueba en navegador (Haiku, Playwright), 8 de 8 pasos OK:
  - Carta en mobile.
  - Error de dirección en delivery.
  - El POST se guarda y abre `wa.me` con el mensaje completo.
  - Configuración con el QR.
  - Badge de "Pedidos web".
  - Aceptar, cobrar y rechazar.
  Nota de MVP1, no de MVP2: el indicador de turno del encabezado (`pos-shell.tsx:137`) sale del estado del store y no se recarga en todas las páginas.
