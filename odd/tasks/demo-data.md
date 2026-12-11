# Demo — datos creíbles y reporte del día

Objetivo: una base de demo convincente para mostrar MVP0 a MVP4 (`planning.md` §3, fila "Demo": "Reporte del día, datos demo creíbles"), generada por un script reproducible.
Rama: `feat/demo-data` · Entrega: `ask-on-risk` · Runner: Vitest (`apps/api`), `tsc --noEmit` · Roles: Opus orquesta, Sonnet desarrolla, Haiku prueba.

## Specs

- **S1 Datos demo creíbles.** `pnpm db:seed:demo` deja el negocio demo (`bar-demo`, plan Premium) listo para presentar:
  - **Catálogo:** bebidas, cervezas, tragos y comidas con estación correcta (barra o cocina), precios en pesos actuales y algún producto pausado.
  - **Equipo:** perfiles con roles distintos (Administrador, Encargado, Cajero, Mozo, Barra, Cocina) y PIN conocidos.
  - **Cajas y mesas:** 2 cajas y 12 mesas en dos zonas.
  - **14 días de historia:**
    - Turnos abiertos y cerrados con arqueo ciego y alguna diferencia de caja, y movimientos de caja.
    - Ventas repartidas por la hora real de un bar, con picos de noche y fines de semana más fuertes.
    - Todos los medios de pago, incluido "QR Mercado Pago" con su intento aprobado.
    - Alguna anulación con supervisor.
    - Pedidos web aceptados y rechazados.
    - Mesas cobradas, algunas con la cuenta dividida.
  - **Hoy, en curso:**
    - Un turno abierto.
    - Mesas ocupadas.
    - Una cuenta con nombre.
    - Comandas pendientes en barra y cocina.
    - Pedidos web pendientes en la bandeja.
  - El script es determinista (semilla fija) y se puede volver a correr: borra y regenera solo los datos del negocio demo, nunca los de otros negocios.
- **S2 Reporte del día con la jornada del bar** (supuesto del orquestador): un bar vende después de medianoche, así que "el día" del reporte es la jornada de 06:00 a 05:59 en hora de Argentina (`America/Argentina/Buenos_Aires`), no el día calendario en UTC. Una venta a las 01:30 del sábado cuenta en la jornada del viernes. El selector de fecha del reporte usa esa jornada.

## Tasks

| ID | Specs | Descripción | Ruta | Estado | Commit |
|---|---|---|---|---|---|
| T1 | S1, S2 | Script `seed-demo` y jornada del reporte | delegado (Sonnet) | pendiente | — |
| T2 | S1–S2 | Verificación con el navegador recorriendo la demo | delegado (Haiku) | pendiente | — |

## Log

- **L1 (2026-12-11, usuario):** "si" (seguir con la Demo después de mergear MVP4, PR #3 `b40b5d5`).
