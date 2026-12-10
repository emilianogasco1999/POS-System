# MVP0 — Cimientos

Objetivo: seguridad multi-negocio, modelo general de catálogo, estados del pedido, plan del negocio y migraciones versionadas.
Rama: `feat/mvp0-foundations` · Entrega: `ask-on-risk` · Runner de tests: Vitest (a instalar en T1) · Spec de referencia: `planning.md` §4.

## Specs

- **S1 (HU-0.1)** Sesión segura del negocio. Criterios de `planning.md` HU-0.1: "Dada una petición a `/api/*` sin sesión, cuando llega a la API, entonces responde `401`." "Dada una petición con la cabecera `x-tenant-id` de otro negocio, cuando llega a la API, entonces la cabecera se ignora y se usan los datos del negocio de la sesión." Error genérico ante credenciales inválidas.
- **S2 (HU-0.2)** Sesión de usuario operativo con PIN. Criterios de `planning.md` HU-0.2, incluido el bloqueo temporal tras 5 intentos fallidos y el usuario creador en cada venta.
- **S3 (HU-0.3)** Catálogo general: `Product` con `Category` y `station` (`bar` | `kitchen`); las bebidas existentes migran a la categoría "Bebidas" con estación `bar`, sin pérdida de datos.
- **S4 (HU-0.4)** Estados del pedido `open`, `pending`, `paid`, `cancelled`; las ventas `completed` migran a `paid`; un pedido `paid` no acepta ítems.
- **S5 (HU-0.5)** Plan del negocio (`standard` | `premium`) con bloqueo de funcionalidades en API (`403`) y en la interfaz.
- **S6 (HU-0.6)** Migraciones de Prisma versionadas en `apps/api/prisma/migrations/`; `pnpm install` sin errores en un clon limpio.

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S6 | Builds aprobados en pnpm, Vitest en la API, migración inicial | inline | ✅ hecho | `8526a33` |
| T2 | S1, S2 | Sesión del negocio y del operador; negocio tomado de la sesión. Risk: item 2 (seguridad) | inline + verificador | ✅ hecho; verificador: B1 corregido en `9013afa` y confirmado en el recheck | `86ffce3`, `9013afa` |
| T3 | S3 | `Drink` → `Product` + `Category` + `station`, con migración de datos. Risk: item 1 (migración de datos) | inline + verificador | ✅ hecho; verificador: cumple, sin blockers | `b3f786f` |
| T4 | S4 | Estados del pedido y migración de `completed` → `paid`. Risk: items 1 y 4 | inline + verificador | ✅ hecho; verificador: cumple, sin blockers | `d2860d7` |
| T5 | S5 | Plan del negocio y bloqueo de funcionalidades. Risk: item 2 | inline + verificador | ✅ hecho; verificador: cumple, sin blockers | `0bfebaa` |

## Log

- **L1 (2026-12-10, usuario):** "Puedes hacerlo solamente si es necesario para el desarrollo, caso contrario podriamos comenzar con el desarrollo de Tano en el repositorio"
- **L2 (2026-12-10):** Rama creada. Commits previos: `15f27ce` (renombre a Tano) y `b2f9bcd` (documentación). Vincular los átomos de Penpot al token no es necesario para el desarrollo; queda como pendiente de diseño.
- **L3 (2026-12-10):** T1 hecho. `pnpm install` funciona (allowBuilds). Postgres de desarrollo en el puerto 5433 (hay un Postgres local en 5432). Los archivos `.env*` están bloqueados para el agente: el usuario debe crear el `.env` de la raíz (variables en `architecture.md` §9). Risk: item 5 (dependencias y configuración de instalación).
- **L4 (2026-12-10):** T2 hecho. Sesiones propias (tabla `sessions`, cookie `httpOnly` `tano_session`), se quitó better-auth. RED: 9 tests fallando (`expected 200 to be 401`, etc.). GREEN: 14/14 en Vitest, `tsc` OK en shared, api y web, y prueba manual con curl contra la API real (401 sin sesión aun con `x-tenant-id`; 401 sin PIN; 200 con PIN; 401 tras logout). Correcciones adicionales: abrir caja ahora verifica que la barra sea del negocio; el login ya no revela si el email existe (hash ficticio). ESLint de la web falla también en archivos no tocados (`Cannot find module 'next/dist/compiled/babel/eslint-parser'`): problema de entorno previo.
- **L5 (2026-12-10):** Verificador de T2: S1 y S2 cumplen, salvo **B1**: el bloqueo por PIN no era atómico (con intentos concurrentes el contador no llegaba a 5). Corregido en `9013afa` con un `UPDATE` atómico. También se corrigió la observación de cookie malformada (500 → 401). RED: `expected null not to be null` y `expected 500 to be 401`. GREEN: 25/25. Observaciones no bloqueantes pendientes: la sesión no revalida que el perfil siga activo; `authLimiter` es por IP y en memoria; hay redundancia entre `allowBuilds` y `onlyBuiltDependencies`; un `apps/api/.env` con `override` podría pisar `TEST_DATABASE_URL`.
- **L6 (2026-12-10):** T3 hecho (`b3f786f`). La migración escrita a mano renombra `drinks` → `products` conservando ids y crea una categoría "Bebidas" por negocio. En desarrollo: 8 bebidas → "Bebidas"/`bar`, y `migrate diff` vacío. RED: 7 tests fallando. GREEN: 23/23 (antes del fix B1). Prueba manual en el navegador: el catálogo muestra categoría y estación, y se creó un producto de cocina desde el formulario. El seed crea las categorías Tragos, Bebidas y Comidas, y comidas de cocina solo en un negocio sin productos. Se lanzó el verificador independiente (recheck de B1 + T3).
- **L7 (2026-12-10):** Recheck de B1: corregido. Verificador de T3: S3 cumple sin blockers. Probó la migración en una base temporal con 3 negocios (uno sin bebidas), 3 productos y 2 ítems de pedido: se conservan ids, precios y disponibilidad, la secuencia continúa, los `order_items` mantienen la FK y `migrate diff` queda vacío. No bloqueante: un negocio nuevo no tiene categorías y debe crear una antes del primer producto. La revisión nativa (RDD) de toda la rama se frenó por `lens_context_budget_exceeded`; queda pendiente revisar por separado los commits de riesgo.
- **L8 (2026-12-10):** T4 hecho (`d2860d7`). La migración renombra el valor del enum `completed` → `paid` en el lugar; probada en una base temporal: la venta `completed` quedó en `paid` y la cancelada no cambió. `POST /api/orders/:id/items` solo acepta pedidos `open` o `pending` (409 si está `paid` o `cancelled`, 404 si es de otro negocio) con un `updateMany` condicional. El criterio 2 de HU-0.4 (pedido web en `pending`) queda con el estado disponible; el alta del pedido web llega en MVP3. RED: 4 tests fallando. GREEN: 30/30.
- **L9 (2026-12-10):** T5 hecho (`0bfebaa`). `Tenant.plan` (`standard` por defecto); `requirePlan` responde 403 con `code: PLAN_REQUIRED` y lee el plan en cada petición; `GET /api/tenants/me`; `/api/tables` es el placeholder protegido hasta MVP4. Web: "Mesas" con candado en Estándar; al pasar a Premium y recargar queda habilitado (probado en el navegador). RED: 4 tests fallando. GREEN: 35/35. Se lanzó un verificador único al cierre de la feature (T4 + T5).
- **L10 (2026-12-10):** Verificador de T4 + T5: S4 y S5 cumplen, sin blockers. Las 5 migraciones aplican en orden con `--single-transaction` en PG 16. Pendiente para MVP3: crear el pedido web en `pending` (criterio 2 de HU-0.4). Regla para más adelante: el endpoint que pase un pedido a `paid` o `cancelled` debe usar un `updateMany` condicionado al estado, igual que `/items`, para no abrir una carrera. MVP0 cerrado. La revisión nativa (RDD) de la rama completa sigue frenada por `lens_context_budget_exceeded`; queda pendiente revisar commit por commit, con consentimiento del usuario.
- **L11 (2026-12-10):** Revisión nativa (RDD) commit por commit; el usuario dio consentimiento en cada una. Aprobados y confirmados: `86ffce3`, `b3f786f`, `9013afa`, `d2860d7` y `0bfebaa`, sin hallazgos bloqueantes. Avisos para trabajo posterior (no bloquean):
  - Sesión: no revalida si el perfil sigue activo ni si el negocio fue cancelado (TTL de 30 días).
  - PIN: una ráfaga simultánea todavía permite N intentos antes de bloquear; hay que reservar el intento antes de comparar. Un bloqueo vencido ya no se limpia en un fallo que no bloquea.
  - Web: el interceptor de 401 compara el texto del mensaje; conviene usar `code`. El refresh de `/api/tenants/me` no se cancela si cambia la sesión.
  - Pedidos: un pedido abierto acepta ítems aunque su turno ya cerró; el cierre de caja no avisa de pedidos abiertos. La migración `completed` → `paid` no tiene rollback seguro con una API anterior. Validar el pedido antes que los productos para devolver 404 coherente.
  - `requirePlan` responde 403 si el negocio no existe; `/me` responde 401.
  - Tests faltantes: PATCH de categorías, pedidos `pending` y `cancelled`, reset y vencimiento del bloqueo, sesión vencida, `/api/tables` sin operador.
