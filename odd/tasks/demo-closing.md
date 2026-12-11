# Cierre de la demo — pendientes y recorrido por plan

Objetivo: resolver los pendientes de la demo (`odd/tasks/demo-data.md` L3) y dejar un negocio de prueba por plan para recorrer el sistema.
Rama: `feat/demo-closing` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` · Roles: Opus orquesta, Sonnet desarrolla, Haiku prueba.

## Specs

- **S1 Historial de turnos cerrados.** Una pantalla "Turnos" lista los turnos cerrados (caja, quién abrió y cerró, apertura y cierre, esperado, declarado, diferencia) con filtro por fechas y caja. El detalle de un turno muestra ventas por medio de pago, movimientos de caja y el arqueo. Solo la ven los perfiles con `cash.view_expected` o `cash.close`.
- **S2 Login sin cifras inventadas.** La tarjeta ilustrativa del login no muestra montos ni órdenes fijas; el selector no dice "Turno activo" ni "??"; el título no es "Acceso de Cajero".
- **S3 Turno recordado vigente.** Si el turno que recuerda el dispositivo ya no está abierto, la app lo descarta (evita "Turno #1" en el banner con "Turno #47" en la tarjeta).
- **S4 Usuarios de prueba por plan.** `pnpm db:seed:demo` deja además un negocio Estándar con datos creíbles y sin funciones Premium (sin mesas, comandas ni cuentas divididas), con sus credenciales documentadas.
- Fuera de alcance (usuario, 2026-12-11): "No es necesario mostrar en produccion como tal, luego realizare un despliegue."

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S2, S3 | Login y turno recordado | inline (Opus) | ✅ hecho | ver rama |
| T2 | S1 | Historial de turnos (API + web) | delegado (Sonnet), paralelo con T3 | ✅ hecho (RED 5/5) | `df774d1` |
| T3 | S4 | Negocio Estándar en el seed demo | delegado (Sonnet), paralelo con T2 | ✅ hecho (sin RED: refactor antes de tests) | `dc838db` |
| T4 | S1–S4 | Recorrido en navegador por plan | delegado (Haiku) | ✅ sin fallas | — |

## Log

- **L1 (2026-12-11, usuario):** "No es necesario mostrar en produccion como tal, luego realizare un despliegue. Necesito solucionar estos puntos y luego me vas a brindar un detalle de cada plan del sistema (que tiene cada uno) y usuarios de prueba con cada plan para hacer un recorrido"
- **L2:** "Lucía aparece dos veces" era el selector desplegado debajo de la tarjeta del perfil elegido, con la etiqueta errónea "Turno activo". "Turno #1 vs #47" venía de un turno guardado en el navegador antes de regenerar la demo.
- **L3 (2026-12-11):** T4 (Haiku) sin fallas en los dos planes.
  - Login, turno recordado y Turnos: el arqueo del turno #105 es coherente.
  - Roles: el Cajero y el Mozo no ven Turnos.
  - En el negocio Estándar, Mesas, Barra y Cocina aparecen bloqueadas con la invitación a Premium.
  - Ajuste: el reporte oculta "QR Mercado Pago" cuando no se usó.
  - "Pago QR" es el QR manual, distinto del de Mercado Pago.
  - La lista de perfiles desplegada debajo del perfil elegido es el comportamiento normal de un selector.
  - Suite: 290/290.
