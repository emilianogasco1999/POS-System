# Tano - Sistemas para bar — Arquitectura

> Describe la arquitectura **actual** (demo) y la arquitectura **objetivo**.
> Producto: [`product.md`](./product.md) · Planificación: [`planning.md`](./planning.md) · Diseño: [`design.md`](./design.md).
> Última actualización: 2026-12-10.

## 1. Resumen

| Aspecto | Actual (demo) | Objetivo |
|---|---|---|
| Repositorio | Monorepo pnpm | Igual |
| Frontend | Next.js 16 + React 19 | Igual |
| Backend | Express 5, lógica en las rutas | Express 5 con capas hexagonales reales |
| Base de datos | PostgreSQL 16 + Prisma 6, sin migraciones | PostgreSQL gestionado + migraciones de Prisma versionadas |
| Autenticación | ✅ Sesión del negocio + operador por PIN + permisos por rol (MVP1) | Igual |
| Multi-negocio | `tenant_id` en todas las tablas, negocio tomado de la sesión | Igual |
| Despliegue | Solo local con Docker (Postgres) | Vercel (a definir, ver §8) |

## 2. Estructura del monorepo

```
POS-System/
├── apps/
│   ├── api/                  @tano/api — API REST (Express 5)
│   │   ├── prisma/           schema.prisma, seed.ts
│   │   └── src/
│   │       ├── config/       env.ts (zod), swagger.ts
│   │       ├── domain/       permissions, order, cash-shift, daily-report
│   │       ├── application/  roles/seed-base-roles
│   │       ├── infrastructure/
│   │       │   ├── auth/     session-store.ts, pin-verifier.ts
│   │       │   └── database/ prisma.client.ts
│   │       └── presentation/
│   │           ├── middlewares/  session, permissions, validate-request, rate-limiter, error-handler
│   │           └── routes/       tenants, profiles, roles, cash-registers, categories, products, cash-shifts, orders, reports, health
│   └── web/                  @tano/web — Next.js (App Router)
│       ├── app/              login, pos, cash-registers, products, roles, reports (páginas)
│       ├── components/       ui/ (shadcn), layout/pos-shell
│       ├── core/             api/api.client.ts, store/ (zustand)
│       ├── features/         auth, cash-registers, products, orders → presentation/ (casi vacío)
│       └── .design/          tokens y mapa de componentes de Penpot
├── packages/
│   ├── shared/               @tano/shared — schemas zod y enums compartidos
│   └── config/               @tano/config — tsconfig base
├── .docker/                  dev (Postgres + pgAdmin) y prod (Postgres)
└── .doc/diagram.md           DBML original del modelo
```

## 3. Stack

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript |
| Gestor de paquetes | pnpm workspaces (pnpm 11) |
| API | Express 5, morgan, express-rate-limit, Swagger UI en `/api-docs` |
| Validación | zod, schemas compartidos en `@tano/shared` |
| ORM | Prisma 6 |
| Base de datos | PostgreSQL 16 |
| Auth | Sesiones propias en la tabla `sessions`, cookie `httpOnly` `tano_session`; contraseñas y PIN con bcrypt |
| Web | Next.js 16.4, React 19, Tailwind CSS v4, shadcn sobre Base UI, Lucide, zustand |
| Formularios | react-hook-form + `@hookform/resolvers/zod` |

## 4. Arquitectura actual (demo)

### 4.1 Vista general

```mermaid
flowchart LR
  subgraph Browser
    W[Next.js web<br/>zustand: tenantId, perfil, carrito]
  end
  subgraph API[Express API :4000]
    MW[requireSession / requireOperator<br/>cookie tano_session → tenantId, profileId]
    R[Rutas<br/>lógica + Prisma]
  end
  DB[(PostgreSQL)]
  W -- "fetch + cookie httpOnly" --> MW --> R --> DB
```

### 4.2 Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/healthz` | Salud del servicio |
| POST | `/api/tenants/login` | Login del negocio; crea la sesión y la cookie `tano_session` |
| POST | `/api/tenants/logout` | Cierra la sesión del dispositivo |
| GET | `/api/tenants/me` | Negocio de la sesión con su plan actual (la web lo lee en cada carga) |
| GET | `/api/tables` | Mapa de mesas (Premium; `403` con `code: PLAN_REQUIRED` en Estándar; permiso `tables.*`): mesas activas `free`/`occupied` con el resumen del pedido abierto (`id`, `ticketNumber`, `total`, `itemsCount`, `openedAt`, `readyCount`) y, aparte, las cuentas abiertas con nombre |
| GET · POST · PATCH | `/api/tables/config`, `/api/tables/config/:id` | Alta, renombrado, zona, orden y (des)activación de mesas (`settings.business`); `409` por nombre repetido o por desactivar una mesa con pedido abierto |
| POST | `/api/tables/:id/open` | Abre una mesa libre como pedido `open` del canal `pos`, sin caja ni turno (`tables.open`); `409 TABLE_OCCUPIED` si ya tiene pedido abierto (índice único parcial + bloqueo de la fila de la mesa) |
| POST | `/api/tables/accounts` | Abre una cuenta con nombre (pedido `open` sin mesa) (`tables.open`) |
| GET | `/api/tables/orders/:orderId` | Detalle de una mesa o cuenta: ítems con estación y estado de preparación |
| POST | `/api/tables/orders/:orderId/assign-register` | Asigna la caja y su turno abierto (bloquea la fila del turno `FOR UPDATE`); `409 NO_OPEN_SHIFT`. La web lo usa antes de `POST /api/orders/:id/mp-qr` (`tables.charge`) |
| POST | `/api/tables/orders/:orderId/charge` | Cobra una mesa o cuenta: asigna caja y turno y reutiliza `chargeOpenOrder`; el pedido pasa a `paid` y la mesa queda libre (`tables.charge`) |
| POST | `/api/tables/orders/:orderId/move` | Mueve ítems (líneas enteras o parte de la cantidad de una línea, conservando snapshots, nota, estación y estado de preparación) a otra mesa o cuenta abierta, o a una mesa libre que se abre (`tables.move`). Bloquea ambos pedidos con el menor id primero; `409 PAYMENT_IN_PROGRESS` con un QR pendiente y `409 SPLIT_IN_PROGRESS` si alguno está dividido. Recalcula ambos totales |
| POST · DELETE | `/api/tables/orders/:orderId/split` | Divide la cuenta en 2 a 20 partes iguales (importe en centavos con piso; la última parte absorbe el resto, la suma es exacta) o deshace la división; solo mientras ninguna parte esté cobrada (`409 SPLIT_PARTS_PAID`) (`tables.split`) |
| POST | `/api/tables/orders/:orderId/splits/:partNumber/charge` | Cobra una parte con medio manual (sin QR de Mercado Pago) en una sola transacción: bloquea el turno de la caja y luego el pedido, pasa la parte `pending` a `paid` de forma condicional (`409 SPLIT_PART_PAID` si ya estaba cobrada) y, al cobrar la última, el pedido pasa a `paid` (`tables.charge`) |
| GET · POST · PATCH | `/api/profiles`, `/api/profiles/:id` | Usuarios operativos del negocio. Dar el rol Administrador (al crear o al cambiar el rol de un perfil que no lo tenía) respeta el tope del plan: `409 ADMIN_LIMIT_REACHED` (Estándar 1, Premium 3; cuenta a todos los perfiles con ese rol, activos o no, y bloquea la fila del negocio para que dos altas simultáneas no superen el tope) |
| GET | `/api/profiles/me` | Perfil y permisos efectivos del operador actual |
| POST | `/api/profiles/pin-login` | Login del operador con PIN; bloqueo de 5 min tras 5 fallos (`423`) |
| POST | `/api/profiles/authorize-pin` | Valida PIN de supervisor con permiso |
| POST | `/api/profiles/logout` | Quita el operador y conserva la sesión del negocio |
| GET · POST · PATCH | `/api/roles`, `/api/roles/:id` | Roles y permisos editables del negocio |
| GET · POST · PATCH | `/api/cash-registers`, `/api/cash-registers/:id` | Cajas / puntos de venta. El PATCH renombra o activa/desactiva; desactivar una caja con turno abierto responde `409 CASH_REGISTER_HAS_OPEN_SHIFT` |
| GET · POST · PATCH | `/api/categories`, `/api/categories/:id` | Categorías del catálogo (nombre único por negocio; 409 si se repite) |
| GET · POST · PATCH | `/api/products`, `/api/products/:id` | Productos (bebidas y comidas) con categoría y estación `bar`/`kitchen`; `?available=true` para la caja |
| GET · POST | `/api/cash-shifts/open` | Consultar y abrir turno de caja |
| GET | `/api/cash-shifts/:id/summary` | Resumen del turno (respeta arqueo ciego sin `cash.view_expected`) |
| GET · POST | `/api/cash-shifts/:id/movements` | Ingresos y egresos de efectivo del turno |
| POST | `/api/cash-shifts/:id/close` | Cerrar turno; bloquea la fila del turno y responde `409 OPEN_ORDERS` si quedan pedidos `open` o `pending` |
| GET · POST | `/api/orders` | Listar ventas y crear una venta de mostrador (nace `paid`; con `paymentMethod: mp_qr` nace `open` hasta que se apruebe el pago) |
| POST | `/api/orders/:id/items` | Agregar ítems a un pedido `open` o `pending`; `409` si está `paid` o `cancelled` |
| POST | `/api/orders/:id/mp-qr` | Crea (o devuelve el vigente) intento de cobro QR de Mercado Pago de una venta `open`: `201 { id, orderId, status, amount, qrData, expiresAt }`; crea la caja (POS) de Mercado Pago de forma perezosa; `409 MP_NOT_LINKED` sin vínculo, `409` si el turno cerró |
| POST | `/api/orders/:id/charge` | Cobra una venta `open` (POS o web aceptada) con `cash\|transfer\|card\|qr` (nunca `mp_qr`); cancela antes cualquier QR pendiente; `400` si el efectivo no cubre el total, `409` si el turno cerró |
| GET | `/api/payments/:id` | Estado del intento (`pending\|approved\|cancelled\|expired\|failed`); si está `pending` consulta a Mercado Pago y, si pagó, aprueba (la venta pasa a `paid` con medio `mp_qr`); una caída de Mercado Pago no rompe la consulta |
| POST | `/api/payments/:id/cancel` | Cancela un intento `pending` (la venta sigue `open` para cobrarla con otro medio); `409 PAYMENT_ALREADY_APPROVED` con el pago aprobado si el cliente pagó antes |
| — | Cobrar con otro medio, anular una venta `open` o agregar ítems con un QR `pending` | Cobrar/anular cancelan antes el QR en Mercado Pago: `409 PAYMENT_ALREADY_APPROVED` si ya pagó, `503 MP_CANCEL_FAILED` si no se pudo cancelar (no se cobra). Agregar ítems: `409 PAYMENT_IN_PROGRESS`. Un pago aprobado sin venta cerrable queda con `needsReview` |
| POST | `/api/webhooks/mercadopago?tenant=<slug>` | Notificación pública de Mercado Pago: valida `x-signature` si el negocio guardó secret (`401`), nunca confía en el cuerpo (relee la orden con `getOrder`), idempotente; `404` si el negocio no existe, `503` si Mercado Pago no responde (para que reintente) |
| POST | `/api/orders/:id/void` | Anular una venta (`orders.void` o PIN supervisor) |
| GET | `/api/reports/daily` | Reporte del día por medio de pago y top 10 productos |
| GET · PATCH | `/api/tenants/settings` | Slug de la carta y número de WhatsApp del negocio (`settings.business`; `409 SLUG_TAKEN`) |
| GET | `/api/public/menu/:slug` | Carta pública sin sesión: productos disponibles por categoría; `404` si el slug no existe o el negocio está cancelado |
| POST | `/api/public/menu/:slug/orders` | Pedido web sin sesión: se guarda `pending` (canal `web`, sin caja ni turno) y devuelve `whatsappUrl` (`wa.me`); `409 ORDERING_DISABLED` sin WhatsApp |
| GET | `/api/payment-settings/status` | `{ mercadoPagoEnabled }`: si el POS puede ofrecer "QR Mercado Pago" (cualquier operador) |
| GET · PUT · DELETE | `/api/payment-settings/mercadopago` | Estado del vínculo (solo últimos 4 del token, nunca el token ni el secret), vincular con token pegado (valida contra Mercado Pago, crea la sucursal, guarda cifrado) y desvincular (`settings.business`; `400 MP_INVALID_TOKEN`, `502 MP_UNAVAILABLE`, `503 MP_NOT_CONFIGURED`) |
| PATCH | `/api/platform/tenants/:id` | Edita un bar (superadmin): `businessName`, `whatsappNumber`, `plan`, `subscriptionStatus`, `maxCashRegisters`, `subscriptionStartsAt`/`subscriptionEndsAt` (`YYYY-MM-DD` o `null`; el fin no puede ser anterior al inicio; informativas, no bloquean) e `internalNotes`. `409 CASH_REGISTERS_OVER_LIMIT` si el tope queda bajo las cajas creadas. `cancelled` bloquea el login y la carta del bar |
| PATCH | `/api/platform/tenants/:id/profiles/:profileId` | Activa/desactiva un perfil (lo desconecta de las sesiones) o cambia su rol; dar el rol Administrador respeta el tope del plan (`409 ADMIN_LIMIT_REACHED`) |
| GET | `/api/web-orders` | Bandeja de pedidos web `pending` y `open` (`web_orders.view`); la web la consulta cada 10 s (solo con la pestaña visible) |
| GET | `/api/web-orders/history` | Historial de pedidos web en cualquier estado (`web_orders.view`), más nuevos primero. Filtros: `fulfillment` (`pickup` · `delivery`), `status` (`pending` · `accepted` · `paid` · `rejected` · `voided`), `from` y `to` (jornadas `YYYY-MM-DD`, 06:00 a 06:00), `page` y `pageSize` (máx. 100). Cada pedido trae `webStatus`: `cancelled` sin turno es `rejected`, con turno es `voided`. Respuesta con `meta { total, page, pageSize }` |
| POST | `/api/web-orders/:id/accept` | Acepta (`pending` → `open`) asignando caja, turno abierto y cajero; bloquea la fila del turno (`FOR UPDATE`) para no cruzarse con el cierre |
| POST | `/api/web-orders/:id/reject` | Rechaza (`pending` → `cancelled`) con motivo opcional |
| POST | `/api/web-orders/:id/charge` | Cobra un pedido web aceptado (`open` → `paid`) con la misma lógica que `/api/orders/:id/charge`; `409` si su turno ya cerró |

### 4.3 Esquema de datos actual

```mermaid
erDiagram
  SuperAdmin {
    int id PK
    string email UK
    string passwordHash
  }
  Tenant ||--o{ Role : define
  Role ||--o{ RolePermission : otorga
  Role ||--o{ Profile : asignado_a
  Tenant ||--o{ Profile : tiene
  Tenant ||--o{ CashRegister : tiene
  Tenant ||--o{ Category : tiene
  Tenant ||--o{ Product : tiene
  Category ||--o{ Product : agrupa
  Tenant ||--o{ CashShift : tiene
  CashShift ||--o{ CashMovement : registra
  Tenant ||--o{ Order : tiene
  CashRegister ||--o{ CashShift : abre
  CashRegister ||--o{ Order : registra
  CashShift ||--o{ Order : agrupa
  Profile ||--o{ CashShift : "abre/cierra"
  Profile ||--o{ Order : crea
  Order ||--o{ Payment : cobra
  Order ||--|{ OrderItem : contiene
  Product ||--o{ OrderItem : vendido_en
  Tenant {
    int id PK
    string businessName
    string email UK
    enum subscriptionStatus "trial|active|past_due|cancelled"
    enum plan "standard|premium"
    int maxCashRegisters
    datetime trialEndsAt
  }
  Role {
    int id PK
    int tenantId FK
    string name
    bool isSystem
  }
  RolePermission {
    int roleId FK
    string permission
  }
  Profile {
    int id PK
    int tenantId FK
    int roleId FK
    string name
    string pinHash
  }
  CashRegister {
    int id PK
    int tenantId FK
    string name
  }
  Category {
    int id PK
    int tenantId FK
    string name "único por negocio"
    int sortOrder
  }
  Product {
    int id PK
    int tenantId FK
    int categoryId FK
    string name
    decimal price
    enum station "bar|kitchen"
    bool isAvailable
  }
  CashShift {
    int id PK
    int cashRegisterId FK
    decimal openingCash
    decimal expectedCash
    decimal declaredCash
    decimal cashDifference
    enum status "open|closed"
  }
  CashMovement {
    int id PK
    int cashShiftId FK
    enum type "in|out"
    decimal amount
    string reason
  }
  Order {
    int id PK
    int cashRegisterId FK
    int ticketNumber "único por negocio"
    enum paymentMethod "cash|transfer|card|qr|mp_qr"
    decimal totalAmount
    enum status "open|pending|paid|cancelled"
    datetime cancelledAt
    int cancelledById FK
    int authorizedById FK
    string cancelReason
  }
  Payment {
    int id PK
    int tenantId FK
    int orderId FK
    enum method "mp_qr"
    enum status "pending|approved|cancelled|expired|failed"
    decimal amount
    string mpOrderId UK "orden de Mercado Pago"
    string idempotencyKey UK
    string qrData "texto EMVCo que la web dibuja como QR"
    datetime expiresAt
    datetime approvedAt
    string mpPaymentId
  }
  OrderItem {
    int id PK
    string productNameSnapshot
    decimal unitPrice
    int quantity
    decimal subtotal
    string note
    enum station "bar|kitchen (copia del producto al enviar)"
    enum prepStatus "pending|ready|delivered"
    datetime sentAt
    datetime readyAt
    datetime deliveredAt
  }
  Table {
    int id PK
    int tenantId FK
    string name UK "único por negocio"
    string area
    int sortOrder
    bool isActive
  }
  OrderSplit {
    int id PK
    int orderId FK
    int partNumber UK "único por pedido"
    decimal amount
    enum status "pending|paid"
    enum paymentMethod
    datetime paidAt
    int cashShiftId FK
    int paidById FK
  }
  Tenant ||--o{ Table : tiene
  Table ||--o{ Order : "pedido abierto"
  Order ||--o{ OrderSplit : "partes de cobro"
```

**Modelo de mesas (MVP4, Premium).** Una mesa o cuenta abierta es un `Order` `open` del canal `pos` con `tableId` o con `accountName` (cuenta sin mesa). Nace sin caja ni turno (`cashRegisterId` y `cashShiftId` nulos), por eso no bloquea el cierre de un turno; al cobrar se le asigna la caja con turno abierto que elige el cajero. Cada mesa tiene como máximo un pedido abierto: índice único parcial `orders_open_table_key` sobre `(tenant_id, table_id) WHERE status = 'open' AND table_id IS NOT NULL` (solo en la migración: Prisma no modela índices parciales, y `prisma migrate diff` queda vacío igualmente). `OrderItem.station` es una copia del producto al crear el ítem (`buildOrderItems`) y `prepStatus` arranca en `pending`; la migración dejó los ítems existentes en `delivered` para que las ventas viejas no lleguen a comandas. `OrderSplit` guarda las partes de una cuenta dividida: mientras exista alguna parte no se pueden agregar ni mover ítems ni cobrar el pedido entero (`SPLIT_IN_PROGRESS`). El reporte del día (`byPaymentMethod`) y el efectivo esperado del turno suman los pedidos divididos por sus partes cobradas (cada parte en efectivo cuenta en el turno donde se cobró; el pedido dividido se excluye de la suma por pedido). Anular una mesa o cuenta abierta sin turno está permitido (libera la mesa) si no tiene partes cobradas. `POST /api/orders/:id/items` acepta pedidos sin turno solo si son mesa o cuenta; el resto sigue exigiendo turno abierto.

### 4.4 Brechas conocidas

| # | Brecha | Impacto | Se resuelve en |
|---|---|---|---|
| 1 | ~~El negocio salía de la cabecera `x-tenant-id`~~ ✅ Resuelto: el negocio sale de la sesión; sin sesión, `401`. | — | MVP0 (T2) |
| 2 | ~~better-auth montado sin sus tablas~~ ✅ Resuelto: se quitó better-auth y se usan sesiones propias. | — | MVP0 (T2) |
| 3 | Dos logins sin sesión: negocio (email y contraseña) y usuario operativo (PIN). Ninguno emite sesión. | Sin control de acceso por rol en la API. | MVP0 |
| 4 | ~~No existe `prisma/migrations`~~ ✅ Resuelto: migración inicial versionada. | — | MVP0 (T1) |
| 5 | `domain/` y `application/` están vacíos; la lógica de negocio vive en las rutas y llama a Prisma directamente. | Lógica difícil de testear y de reutilizar. | MVP0 en adelante |
| 6 | ~~`OrderStatus` solo tiene `completed` y `cancelled`~~ ✅ Resuelto: `open`, `pending`, `paid`, `cancelled`; las ventas `completed` pasaron a `paid`. | — | MVP0 (T4) |
| 7 | ~~El catálogo es solo `Drink`~~ ✅ Resuelto: `Product` + `Category` + `station`; las bebidas existentes migraron a la categoría "Bebidas" con estación `bar`. | — | MVP0 (T3) |
| 8 | ~~Roles fijos (`admin`, `barra`) en un enum.~~ ✅ Resuelto: `Role` y `RolePermission` editables + autorización por PIN. | — | MVP1 (T1) |
| 9 | ~~No hay tests~~ ✅ Vitest + supertest configurados en la API; cobertura en crecimiento. | — | MVP0 en adelante |
| 10 | ~~`pnpm install` fallaba bajo pnpm 11~~ ✅ Resuelto: `allowBuilds` en `pnpm-workspace.yaml`. | — | MVP0 (T1) |

## 5. Arquitectura objetivo

### 5.1 Capas en la API (hexagonal)

```mermaid
flowchart TB
  subgraph presentation
    RT[Rutas Express<br/>validan con zod y traducen HTTP]
    AU[Middleware de auth<br/>sesión → tenantId, profileId, permisos]
  end
  subgraph application
    UC[Casos de uso<br/>CreateOrder, CloseCashShift, SubmitWebOrder...]
    PT[Puertos<br/>OrderRepository, PaymentGateway, Clock...]
  end
  subgraph domain
    EN[Entidades y reglas<br/>Order, CashShift, Product, Permission]
  end
  subgraph infrastructure
    PR[Adaptadores Prisma]
    MP[Adaptador Mercado Pago]
    BA[Sesiones propias]
  end
  RT --> AU --> UC
  UC --> EN
  UC --> PT
  PR -. implementa .-> PT
  MP -. implementa .-> PT
```

Reglas:

- `domain` no importa nada de Express ni de Prisma.
- Los casos de uso reciben sus dependencias por puertos (interfaces), lo que permite testearlos con dobles en memoria.
- Las rutas solo traducen HTTP ↔ caso de uso.
- `@tano/shared` mantiene los schemas zod de entrada y salida, compartidos con la web.

### 5.2 Frontend

- Rutas por módulo en `app/` y lógica de cada módulo en `features/<módulo>/` siguiendo el patrón contenedor–presentacional:
  - `features/<módulo>/presentation/components/` para componentes presentacionales;
  - `features/<módulo>/application/` para hooks y stores del módulo.
- Componentes base en `components/ui/` (shadcn), alineados a los tokens de [`design.md`](./design.md).
- Rutas públicas sin sesión: `/m/[slug]` (carta y pedido web).
- Panel del superadministrador en `/admin` (o una aplicación separada, a decidir).

### 5.3 Autenticación y autorización objetivo

```mermaid
sequenceDiagram
  participant D as Dueño / dispositivo
  participant W as Web
  participant A as API
  D->>W: email + contraseña del negocio
  W->>A: POST /api/tenants/login
  A-->>W: cookie de sesión del negocio (tenantId)
  Note over W: El dispositivo queda vinculado al negocio
  D->>W: elige usuario + PIN
  W->>A: POST /api/profiles/pin-login
  A-->>W: sesión de operador (profileId, permisos)
  W->>A: petición con ambas sesiones
  A->>A: tenantId y permisos salen de la sesión, nunca de la cabecera
```

- El negocio **siempre** se toma de la sesión (✅ implementado en MVP0). Quién crea una venta o abre y cierra una caja también sale de la sesión, nunca del cuerpo de la petición.
- Cada caso de uso verifica el permiso requerido (ver catálogo en `product.md` §5.3).
- El superadministrador tiene un login y una sesión separados.

### 5.4 Esquema de datos objetivo

Cambios principales sobre el actual:

- `Drink` → `Product` con `Category` y `station` (`bar` | `kitchen`).
- ~~`Bar` → `CashRegister`~~ ✅ Resuelto.
- Roles y permisos como datos (`Role`, `RolePermission`) en lugar de enum.
- `Order` con estados y canal de origen; `OrderItem` con nota y estado de preparación.
- `CashMovement` para ingresos y egresos.
- ~~`Plan` en el negocio~~ ✅ (T5) y `WebOrder` / datos del cliente para el pedido web.
- `Payment` para registrar intentos de cobro (por ejemplo, QR de Mercado Pago).
- `DiningTable` para mesas y cuentas abiertas (Premium).

```mermaid
erDiagram
  Tenant ||--o{ CashRegister : tiene
  Tenant ||--o{ Category : tiene
  Tenant ||--o{ Product : tiene
  Tenant ||--o{ Role : define
  Tenant ||--o{ Profile : tiene
  Tenant ||--o{ DiningTable : tiene
  Role ||--o{ RolePermission : otorga
  Role ||--o{ Profile : asignado_a
  Category ||--o{ Product : agrupa
  CashRegister ||--o{ CashShift : abre
  CashShift ||--o{ CashMovement : registra
  CashShift ||--o{ Order : agrupa
  DiningTable ||--o{ Order : "cuenta abierta"
  Order ||--|{ OrderItem : contiene
  Order ||--o{ Payment : cobra
  Product ||--o{ OrderItem : vendido_en
  Tenant {
    int id PK
    string businessName
    string slug UK "para /m/slug"
    string whatsappPhone
    enum plan "standard|premium"
    bool invoicingEnabled
    enum subscriptionStatus
    int maxCashRegisters
  }
  Role {
    int id PK
    int tenantId FK
    string name
    bool isSystem "Administrador no editable"
  }
  RolePermission {
    int roleId FK
    string permission "ej. orders.void"
  }
  Profile {
    int id PK
    int tenantId FK
    int roleId FK
    string name
    string pinHash
  }
  Category {
    int id PK
    int tenantId FK
    string name
    int sortOrder
  }
  Product {
    int id PK
    int tenantId FK
    int categoryId FK
    string name
    decimal price
    enum station "bar|kitchen"
    bool isAvailable
  }
  CashRegister {
    int id PK
    int tenantId FK
    string name
  }
  CashShift {
    int id PK
    int cashRegisterId FK
    decimal openingCash
    decimal expectedCash
    decimal declaredCash
    decimal cashDifference
    enum status "open|closed"
  }
  CashMovement {
    int id PK
    int cashShiftId FK
    enum type "in|out"
    decimal amount
    string reason
  }
  DiningTable {
    int id PK
    int tenantId FK
    string name
    enum status "free|occupied"
  }
  Order {
    int id PK
    int ticketNumber
    enum channel "counter|table|web"
    enum status "open|pending|paid|cancelled"
    string customerName
    string customerPhone
    enum fulfillment "dine_in|pickup|delivery"
    string deliveryAddress
    decimal totalAmount
  }
  OrderItem {
    int id PK
    string productNameSnapshot
    decimal unitPrice
    int quantity
    string note
    enum station "bar|kitchen"
    enum prepStatus "queued|ready|served"
  }
  Payment {
    int id PK
    int orderId FK
    enum method "mp_qr"
    decimal amount
    enum status "pending|approved|cancelled|expired|failed"
    string mpOrderId "id de Mercado Pago"
  }
```

### 5.5 Máquina de estados del pedido

```mermaid
stateDiagram-v2
  [*] --> open: mostrador o mesa
  [*] --> pending: pedido web
  pending --> open: aceptado
  pending --> cancelled: rechazado
  open --> paid: cobro aprobado
  open --> cancelled: anulado (permiso)
  paid --> cancelled: anulación con permiso
  paid --> [*]
  cancelled --> [*]
```

### 5.6 Integraciones

| Integración | Mecanismo | Notas |
|---|---|---|
| WhatsApp (pedido web) | Enlace `https://wa.me/<número>?text=<pedido>` | Sin API ni costo. El pedido se guarda antes de abrir WhatsApp. |
| Mercado Pago QR | API de Mercado Pago: crear orden con QR por monto y recibir el webhook de pago | Requiere credenciales del negocio y una URL pública para webhooks. Primero en entorno de pruebas. |
| ARCA (módulo opcional) | Servicios web de facturación electrónica | Fase final (MVP5). |

## 6. Decisiones de arquitectura

| # | Decisión | Estado |
|---|---|---|
| ADR-1 | Monorepo pnpm con contratos zod compartidos | Aceptada |
| ADR-2 | Multi-negocio con `tenant_id` en todas las tablas (base compartida) | Aceptada |
| ADR-3 | Negocio y operador derivados de la sesión, nunca de cabeceras ni del cuerpo | Aceptada (MVP0) |
| ADR-8 | Sesiones propias (tabla `sessions`, token aleatorio hasheado con SHA-256) en lugar de better-auth: el modelo de dos niveles (negocio + operador con PIN) no encaja en el usuario único de better-auth | Aceptada (MVP0) |
| ADR-4 | Capas hexagonales en la API; casos de uso testeables sin base de datos | Propuesta (MVP0) |
| ADR-5 | Migraciones de Prisma versionadas en lugar de `db push` | Propuesta (MVP0) |
| ADR-6 | Pedido web vía enlace de WhatsApp, sin API oficial | Aceptada |
| ADR-7 | Solo web, 100 % online | Aceptada |

## 7. Calidad

- **Tests:** Vitest + supertest en `apps/api` (`test/**/*.test.ts`). Unitarios de dominio y casos de uso; integración de rutas contra la base `tano_test`.
- **Verificación de tipos:** `tsc --noEmit` en `shared`, `api` y `web`.
- **Lint y formato:** ESLint en web y Prettier en el monorepo.

## 8. Despliegue (objetivo, no implementado)

Destino previsto: **Vercel**. Decisiones abiertas:

1. **Cómo corre la API Express en Vercel:** como funciones serverless dentro de Vercel, o en un servicio aparte (Railway, Render, Fly) con solo la web en Vercel.
2. **Postgres gestionado:** Neon, Supabase o Vercel Postgres; considerar el pool de conexiones con Prisma en serverless.
3. **URL pública estable para los webhooks de Mercado Pago.**
4. Variables de entorno por ambiente: `DATABASE_URL`, `CORS_ORIGIN`, credenciales de Mercado Pago.
5. **Cookie entre dominios:** si la web y la API quedan en dominios distintos, la cookie `tano_session` necesita `SameSite=None; Secure` o servir ambas bajo el mismo dominio.

## 9. Desarrollo local

Crear un archivo `.env` en la raíz del repositorio (lo leen la API, el seed y Prisma vía `apps/api/prisma.config.ts`):

```bash
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=tano
POSTGRES_PORT=5433          # 5433 si ya hay un Postgres local en 5432
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/tano?schema=public
PORT=4000
CORS_ORIGIN=http://localhost:3000
MP_CREDENTIALS_KEY=            # base64 de 32 bytes (openssl rand -base64 32); sin ella no se puede vincular Mercado Pago (503)
# PUBLIC_API_URL=https://api.tudominio.com   # opcional: base de la URL del webhook que se muestra en /settings
# MP_API_BASE_URL=https://api.mercadopago.com
```

```bash
pnpm install            # los builds de Prisma y esbuild están aprobados en pnpm-workspace.yaml
pnpm dev:db             # Postgres + pgAdmin en Docker (usa POSTGRES_PORT del .env)
pnpm db:migrate         # aplica las migraciones de apps/api/prisma/migrations
pnpm db:seed            # datos demo (login: demo@tano.local / admin1234, PIN 123456)
pnpm --filter @tano/shared build   # la API importa el build de @tano/shared
pnpm test               # tests de la API (Vitest)
pnpm dev                # api :4000 y web :3000
```

### Superadministrador de plataforma

```bash
pnpm db:seed            # en desarrollo deja además al superadministrador: superadmin@tano.local / superadmin1234
PLATFORM_ADMIN_PASSWORD='una-clave-larga' pnpm platform:create-admin -- --email persona@tano.app --name "Nombre"
```

El comando lee la contraseña de `PLATFORM_ADMIN_PASSWORD` o la pide por consola sin mostrarla (nunca por argumento, para que no quede en el historial del shell); exige al menos 10 caracteres y rechaza emails repetidos. El seed omite al superadministrador de prueba cuando `NODE_ENV=production`. La sesión usa la cookie `tano_platform`, independiente de `tano_session`, y dura 12 horas.

Endpoints de plataforma para gestionar bares (todos exigen la cookie `tano_platform`; una sesión de negocio recibe `401`):

- `GET /api/platform/tenants`: lista de bares (más nuevos primero) con plan, estado de suscripción y cantidad de perfiles.
- `POST /api/platform/tenants`: alta de un bar en una sola transacción (negocio, 6 roles base, caja "Caja Principal" y perfil Administrador). Email o slug repetidos responden `409` sin crear nada.
- `GET /api/platform/tenants/:id`: detalle con perfiles (rol, activo, bloqueado, intentos fallidos) y cantidad de cajas.
- `POST /api/platform/tenants/:id/admins`: agrega un perfil con el rol Administrador del bar.
- `POST /api/platform/tenants/:id/profiles/:profileId/reset-pin`: PIN nuevo, borra intentos y bloqueo, y desconecta el perfil de sus sesiones.

La lógica vive en `apps/api/src/application/platform/tenants.ts`.

Los tests de integración usan la base `tano_test` (configurable con `TEST_DATABASE_URL`).

### Datos demo creíbles

```bash
pnpm db:seed:demo       # regenera los negocios demo (tarda ~1-2 s; determinista e idempotente)
```

Borra y regenera solo los datos de los negocios `bar-demo` (Premium) y `cerveceria-estandar` (Estándar): catálogo, mesas, turnos, ventas y pedidos web; nunca toca otros negocios ni la fila del negocio (login y vínculo de Mercado Pago). Cada uno genera 14 jornadas de historia y la jornada actual en curso. `bar-demo` suma mesas ocupadas, cuenta "Cumple de Caro", comandas pendientes y pago con QR de Mercado Pago; `cerveceria-estandar` solo usa funciones del plan Estándar (ventas de mostrador, anulaciones, movimientos de caja, cierres a ciegas con diferencias, pedidos web por QR de menú/WhatsApp y 2 pendientes hoy; sin mesas, cuentas, división de cuenta ni `mp_qr`).

| Negocio | Login del negocio | Perfiles (PIN) |
|---|---|---|
| Tano Bar Demo (`bar-demo`, Premium) | `demo@tano.local` / `admin1234` | Lucía (Administrador) `123456` · Martín (Encargado) `222222` · Sofi (Cajero) `333333` · Nico (Mozo) `444444` · Juli (Barra) `555555` · Rami (Cocina) `666666` |
| La Esquina Cervecería (`cerveceria-estandar`, Estándar) | `estandar@tano.local` / `admin1234` | Paula (Administrador) `123456` · Diego (Encargado) `222222` · Vale (Cajero) `333333` |

El reporte del día usa la jornada del bar: de 06:00 a 06:00 hora de Argentina (`apps/api/src/domain/business-day.ts`), no el día calendario.
