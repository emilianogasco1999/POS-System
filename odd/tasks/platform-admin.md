# Panel de superadministrador (Plataforma)

Objetivo: que el equipo de Tano dé de alta bares, cree sus administradores y blanquee PINs sin tocar la base de datos (HU-R.1 reducida).
Rama: `feat/platform-admin` · Entrega: `ask-on-risk` (previsión ~1.300 líneas, se pregunta la estrategia de cadena al publicar) · Runner: Vitest (`apps/api`), `tsc --noEmit` · Roles: Opus orquesta, Sonnet desarrolla, Haiku prueba.

## Specs

- **S1 Acceso de superadministrador separado.** Pedido: "Me interesa poder tener un panel supardmin para poder crear nuevos bares". Un superadministrador entra con email y contraseña en `/platform/login`. Su sesión es independiente de la de los negocios: no entra al POS de ningún bar ni ve sus ventas, y una sesión de negocio no puede llamar a `/api/platform/*` (responde `401`). Los superadministradores no se crean desde la web: se crean por consola (`pnpm platform:create-admin`). El seed de desarrollo deja uno de prueba.
- **S2 Listado de bares.** El panel lista los negocios: nombre, email de acceso, slug, plan, estado de suscripción, cantidad de perfiles y fecha de alta.
- **S3 Crear bar.** Pedido: "algo sencillo como poder crear bares". Un formulario crea un negocio con nombre, email y contraseña de acceso, slug de la carta (sugerido a partir del nombre y editable), WhatsApp opcional, plan (Estándar o Premium) y tope de cajas. En la misma operación crea los 6 roles base (`createTenantWithBaseRoles`), una caja "Caja Principal" y el primer perfil Administrador con su nombre y PIN. Si el email o el slug ya existen, no crea nada y explica cuál choca.
- **S4 Crear administradores.** Pedido: "usuarios administradores". En el detalle de un bar se ven sus perfiles (nombre, rol, activo, bloqueado). El superadministrador puede agregar un perfil con rol Administrador indicando su nombre y PIN.
- **S5 Blanqueo de PIN.** Pedido: "+ blanqueo de pin". El superadministrador define un PIN nuevo (de 4 a 6 dígitos) para cualquier perfil de un bar. El blanqueo borra los intentos fallidos y el bloqueo, y desconecta ese perfil de los dispositivos donde estaba en uso, que vuelven al selector de perfiles.
- **S6 Registro de acciones.** *Fuera de alcance por ahora (usuario, 2026-12-11: "dejemos S6 afuera de momento").* Cada alta de bar, alta de administrador y blanqueo quedaría registrado: quién lo hizo, cuándo y sobre qué negocio y perfil.
- **S7 Mensajes y límites de login (hallazgos A y B del e2e).** Pedido: "correji en la misma rama". (A) El login del POS y el diálogo de autorización muestran un mensaje en español según el motivo: PIN incorrecto (401), perfil bloqueado (423) o demasiados intentos (429), en vez de "PIN incorrecto" para todo o el texto en inglés de la API. (B) Los PIN errados de un dispositivo no bloquean a los otros dispositivos del bar ni al login del negocio o de la plataforma desde la misma IP.
- Fuera de alcance de esta entrega (quedan en HU-R.1): registro de acciones (S6), suspender o cancelar un bar, cambiar de plan desde el panel, blanquear la contraseña del negocio, facturación de la suscripción.

## Decisiones de diseño

- **Identidad propia.** Tablas nuevas `PlatformAdmin` (email, hash de contraseña, nombre) y `PlatformSession`, con el mismo esquema que `Session` (solo se guarda el SHA-256 del token). Cookie `tano_platform` aparte de `tano_session`. No se reutiliza `Tenant` con un indicador especial: así un error en los permisos de un negocio no puede escalar a la plataforma.
- **Rutas.** `/api/platform/auth/{login,logout,me}` y `/api/platform/tenants[...]`. Se montan antes de `app.use('/api', requireSession)` con su propio middleware `requirePlatformAdmin` y el `authLimiter` en el login. El `tenantId` de estas rutas viene de la URL, no de una sesión de negocio: es la única parte del sistema donde pasa eso.
- **Reutilización.** El alta usa `createTenantWithBaseRoles` (`apps/api/src/application/roles/seed-base-roles.ts:42`). Los PINs y las contraseñas usan los mismos esquemas de `@tano/shared` (PIN `^\d{4,6}$`) y `bcrypt` con 10 rondas. El blanqueo hace lo mismo que el cambio de PIN de `profiles.routes.ts:215-222` (hash nuevo, `failedPinAttempts: 0`, `lockedUntil: null`) y además desvincula el perfil de sus sesiones.
- **Web.** Una sección `/platform` fuera de `PosShell`, con su propio layout, que no usa `usePosStore`. Pantallas: login, listado, formulario de alta, detalle con perfiles, y el diálogo de blanqueo.

## Tasks

| ID | Specs | Tarea | Ruta | Riesgo | Estado | Commit |
|---|---|---|---|---|---|---|
| T1 | S1 | Migración `PlatformAdmin`, `PlatformSession`; auth de plataforma (login, logout, me, middleware); comando `platform:create-admin`; superadmin en el seed de desarrollo; tests | delegado (Sonnet, rol de desarrollador pedido por el usuario) | ítems 1 y 2 | hecho y verificado | a1d594c |
| T2 | S2–S5 | API `/api/platform/tenants`: listar, crear (transacción completa), detalle con perfiles, crear administrador, blanquear PIN; tests | delegado (Sonnet) | ítem 2 | hecho y verificado | 5f33a6a |
| T3 | S1–S5 | Web `/platform`: login, listado, alta, detalle y blanqueo | delegado (Sonnet) | ninguno | hecho | e55739f |
| T5 | S7 | Limitadores separados: `authLimiter` (negocio, por IP), `platformLoginLimiter` (por IP) y `pinLimiter` (por sesión de dispositivo); helper `authErrorMessage` en la web para login y diálogo de autorización | inline (Opus) | ítem 2 | hecho, verificación en curso | — |
| T4 | S1–S5 | Verificación independiente (todo el documento) y recorrido e2e con Haiku: crear un bar, entrar con su admin, bloquear un PIN y blanquearlo | Haiku | — | hecho | — |

T1 y T2 llevan verificador independiente porque tocan autenticación y migración.

## Criterios de verificación

- Sesión de negocio → `/api/platform/*` = `401`. Sesión de plataforma → `/api/orders` = `401`.
- Login de plataforma con contraseña mala = `401` con el mismo tiempo de respuesta que un email inexistente (como `tenants.routes.ts`).
- Alta con email o slug repetido = `409` y la base sin cambios (ni roles ni caja huérfanos).
- Bar recién creado: login con su email, selector con el perfil Administrador, PIN correcto entra y el menú completo aparece.
- Blanqueo sobre un perfil bloqueado: el PIN nuevo entra al primer intento; el PIN viejo falla; la sesión previa de ese perfil vuelve al selector.
- `pnpm --filter @tano/api test` completo y `tsc --noEmit` en shared, api y web.

## Log

- **L1 (2026-12-11, usuario):** "Me interesa poder tener un panel supardmin para poder crear nuevos bares, inclusive algo sencillo como poder crear bares y usuarios administradores + blanqueo de pin, planifiquemos esta mejora y documentemos"
- **L2 (2026-12-11, análisis):** hoy no existe rol de plataforma ni ruta que cree negocios; solo los seeds. Ya existen `createTenantWithBaseRoles` y, dentro de cada bar, el alta de perfiles y el cambio de PIN con `settings.users` (`profiles.routes.ts:160-230`). Plan escrito; la implementación espera la confirmación del usuario.
- **L3 (2026-12-11, usuario):** "Arranquemos con T1, dejemos S6 afuera de momento"
- **L4 (2026-12-11, T1):** Sonnet implementó T1. RED: 9/10 tests fallaron antes de implementar. GREEN: `platform-auth.test.ts` 10/10 y suite completa 300/300; `tsc` de shared y api OK. Migración generada con `prisma migrate diff` (no hay `.env` en el repo) y aplicada a la base de desarrollo con `DATABASE_URL` explícita. Chequeo del orquestador: consola crea `superadmin@tano.local`, rechaza el email repetido (sin distinguir mayúsculas); en la API en vivo login y `/me` responden 200, la cookie de plataforma recibe 401 en `/api/orders` y la contraseña errónea, 401.
- **L5 (2026-12-11, verificación T1):** verificador independiente: S1 pasa, sin bloqueos (aislamiento de cookies en vivo, tiempos iguales en login fallido, solo hash del token, migración aditiva). Notas para T2: montar `/api/platform/tenants` antes de `app.use('/api', requireSession)` y testear que una sesión de negocio recibe 401 (no 404). Pendiente para el despliegue: el seed crea el superadmin de prueba salvo con `NODE_ENV=production`; en producción hay que asegurar esa variable o no correr el seed.
- **L6 (2026-12-11, T2):** Sonnet implementó T2. RED: 12/13 fallaron antes de implementar. GREEN: `platform-tenants.test.ts` 13/13 (repetido por el orquestador) y suite completa 313/313; `tsc` de shared y api OK. `createTenantWithBaseRoles` delega en `createTenantWithBaseRolesIn(tx, data)` para compartir la transacción; los seeds no cambian (`seed-demo.test.ts` pasa).
- **L7 (2026-12-11, verificación T2):** verificador independiente: S2–S5 pasan, sin bloqueos (401 con sesión de negocio en las 6 rutas, 409 con email en otra capitalización, 400 en cada campo inválido, blanqueo de punta a punta sobre un perfil bloqueado, 404 entre negocios). Dejó en la base de desarrollo los negocios de prueba `verify-uno` y `verify-dos`; se borran con `pnpm db:seed:demo` solo si se resiembra todo, si no quedan. Nota: el 409 nombra el campo solo en el texto; la web lo traduce por mensaje.
- **L8 (2026-12-11, T3):** Sonnet implementó la web `/platform` (login, listado, alta, detalle, diálogos de administrador y blanqueo) con un cliente axios propio (`core/api/platform.ts`) cuyo 401 lleva a `/platform/login` sin tocar `usePosStore`. `tsc` de web OK (repetido por el orquestador); las 4 rutas responden 200. `lint` falla con 14 errores ya existentes en otros archivos; en los archivos nuevos solo un aviso igual al de `api.client.ts`. Sin runner de tests en web: lo cubre el e2e de T4.
- **L9 (2026-12-11, e2e T4 con Haiku):** S1–S5 pasan en el navegador: redirección sin sesión, alta con slug sugerido y cajas según plan, email repetido marcado en el campo, segundo administrador, bloqueo por 5 PIN errados visible en el panel, blanqueo (PIN viejo rechazado, nuevo entra al primer intento), aislamiento de sesiones en ambos sentidos, sin errores de consola. Datos creados: negocio `bar-e2e-prueba` (e2e-bar@tano.local / e2epass123) con Ana E2E (4321) y Beto E2E (9876). Hallazgos previos a esta feature, fuera de alcance: (A) `apps/web/app/login/page.tsx:102-103` muestra "PIN incorrecto" para cualquier error, incluso 423 (bloqueado) y 429 (límite); (B) `authLimiter` (15 fallos cada 15 min por IP, `rate-limiter.ts:10-13`) también cubre el login por PIN, así que en un bar detrás de una sola IP los errores de un mozo bloquean a todos.
- **L10 (2026-12-11, usuario):** "correji en la misma rama"
- **L11 (2026-12-11, T5):** al revisar B apareció algo peor: una sola instancia de `authLimiter` contaba juntos los fallos del login del negocio, del PIN y de la plataforma por IP, así que los PIN errados de un mozo bloqueaban también el login del bar y el del superadmin. Ahora cada login tiene su contador y el del PIN es por sesión de dispositivo; el bloqueo por perfil (5 fallos) sigue frenando la fuerza bruta. RED: `auth-rate-limits.test.ts` falló (sin código `RATE_LIMITED`, y el dispositivo B y el login del negocio quedaban bloqueados). GREEN: 1/1 y suite completa 314/314; `tsc` de api y web OK. Se mantiene sin límite propio la autorización por PIN que viaja dentro de la acción (anular, movimientos, cierre): la frena el bloqueo por perfil y `apiLimiter`.
