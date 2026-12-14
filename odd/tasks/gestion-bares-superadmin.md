# Superadmin: gestión de bares
Objetivo: el superadmin administra cada bar (datos, plan, estado, fechas, administradores). Rama: main (commits directos). Runner: vitest (apps/api), tsc (web).

## Specs
- S1 "no puedo cambiar su plan": PATCH de bar con `plan` (standard|premium).
- S2 "editar su fecha de vencimiento, inicio": fechas de inicio y vencimiento (`YYYY-MM-DD`, opcionales, vencimiento >= inicio). Decisión del usuario: "Solo informativo de momento" (el vencimiento marca "Vencido", no bloquea).
- S3 "dar de bajas planes": cambiar el estado (trial|active|past_due|cancelled); "cancelled" ya bloquea el acceso del bar. Con confirmación en la UI.
- S4 "no puedo administrar los administradores": activar/desactivar perfiles y cambiar su rol desde el panel; dar el rol Administrador respeta el tope del plan.
- S5 (asumido): editar nombre, WhatsApp, tope de cajas y notas internas. El tope de cajas no puede quedar debajo de las cajas ya creadas (409). Bajar de plan no quita administradores existentes.

## Tasks
- [x] T1 · S1–S3, S5 · API + schema + migración (fechas) · 96c1bc9 (RED 10 tests → GREEN; suite 338/338)
- [x] T2 · S4 · API perfiles (activar/desactivar, rol) · 96c1bc9
- [x] T3 · S1–S5 · UI detalle y listado ("Vencido") · verificado en navegador (plan, fechas, baja/reactivar, editar datos, administrar perfil)
- [x] T4 · docs + cierre · demo.md, architecture.md

## Log
- L1 (2026-12-13) usuario: "Como superadmin no puedo administrar los bares, no puedo cambiar su plan, editar su fecha de vencimiento, inicio, no puedo administrar los administradores y no puedo dar de bajas planes ni nada."
- L2 (2026-12-13) usuario: "Solo informativo de momento" (vencimiento).
- L3 hallazgo: tests con fecha UTC fallaban entre 21:00 y 24:00 ART; corregidos con businessDayOf (e2d37cf).
