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
| T1 | S6 | Builds aprobados en pnpm, Vitest en la API, migración inicial | inline | pendiente | — |
| T2 | S1, S2 | Sesión del negocio y del operador; negocio tomado de la sesión. Risk: item 2 (seguridad) | inline + verificador | pendiente | — |
| T3 | S3 | `Drink` → `Product` + `Category` + `station`, con migración de datos | inline | pendiente | — |
| T4 | S4 | Estados del pedido y migración de `completed` → `paid` | inline | pendiente | — |
| T5 | S5 | Plan del negocio y bloqueo de funcionalidades | inline | pendiente | — |

## Log

- **L1 (2026-12-10, usuario):** "Puedes hacerlo solamente si es necesario para el desarrollo, caso contrario podriamos comenzar con el desarrollo de Tano en el repositorio"
- **L2 (2026-12-10):** Rama creada. Commits previos: `15f27ce` (renombre a Tano) y `b2f9bcd` (documentación). Vincular los átomos de Penpot al token no es necesario para el desarrollo; queda como pendiente de diseño.
