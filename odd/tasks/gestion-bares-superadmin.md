# Superadmin: gestión de bares
Objetivo: el superadmin administra cada bar (datos, plan, estado, fechas, administradores). Rama: main (commits directos). Runner: vitest (apps/api), tsc (web).

## Specs
- S1 "no puedo cambiar su plan": PATCH de bar con `plan` (standard|premium).
- S2 "editar su fecha de vencimiento, inicio": fechas de inicio y vencimiento (`YYYY-MM-DD`, opcionales, vencimiento >= inicio). Decisión del usuario: "Solo informativo de momento" (el vencimiento marca "Vencido", no bloquea).
- S3 "dar de bajas planes": cambiar el estado (trial|active|past_due|cancelled); "cancelled" ya bloquea el acceso del bar. Con confirmación en la UI.
- S4 "no puedo administrar los administradores": activar/desactivar perfiles y cambiar su rol desde el panel; dar el rol Administrador respeta el tope del plan.
- S5 (asumido): editar nombre, WhatsApp, tope de cajas y notas internas. El tope de cajas no puede quedar debajo de las cajas ya creadas (409). Bajar de plan no quita administradores existentes.

## Tasks
- [ ] T1 · S1–S3, S5 · API + schema + migración (fechas) · commit: —
- [ ] T2 · S4 · API perfiles (activar/desactivar, rol) · commit: —
- [ ] T3 · S1–S5 · UI detalle y listado ("Vencido") · commit: —
- [ ] T4 · docs + cierre · commit: —

## Log
- L1 (2026-12-13) usuario: "Como superadmin no puedo administrar los bares, no puedo cambiar su plan, editar su fecha de vencimiento, inicio, no puedo administrar los administradores y no puedo dar de bajas planes ni nada."
- L2 (2026-12-13) usuario: "Solo informativo de momento" (vencimiento).
