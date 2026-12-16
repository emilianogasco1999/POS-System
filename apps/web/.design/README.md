# Tano — Especificación del sistema de diseño (`.design`)

Fuente única de verdad extraída del archivo de Penpot **`POS - System`** (páginas `Components` y `Design`) para implementar la interfaz en `apps/web` (Next.js 16 + React 19 + Tailwind v4 + shadcn sobre Base UI + Lucide).

La guía completa (marca, criterios de uso, pantallas, brechas y diferencias con el código) está en [`../../../design.md`](../../../design.md). **La versión 2 (rediseño unificado, 2026-12) prevalece sobre la v1 donde difieran**; ver la sección "Versión 2" de esa guía.

## Archivos

- [`tokens.json`](./tokens.json): tokens de Penpot (`Tailwind/Primitives`, `Shadcn/Semantic-Light`, `Shadcn/Semantic-Dark`), tipografías, espaciado, radios y bordes. Cada token semántico incluye su referencia (`{orange.600}`) y su valor resuelto.
- [`tokens.css`](./tokens.css): variables CSS listas para usar (`:root` y `.dark`), con los tokens v2 (`faint`, `primary-ink` y los pares `*-bg` / `*-ink` de cada estado). La fuente en código es `app/globals.css`.
- La clave `v2` de `tokens.json` resume la escala v2: alturas de control, radios, shell, tipografía y movimiento.
- [`components-map.md`](./components-map.md): mapa de componentes de Penpot a `apps/web`, a primitivas de shadcn y a endpoints de `apps/api`.

## Breakpoints y grillas

| Destino | Viewport | Columnas | Margen | Gutter | Grilla base |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Escritorio / tablet** | `1366 × 1024` (`lg:`) | 12 | `24px` | `16px` | `8px` |
| **Móvil** | `390 × 844` (por defecto) | 4 | `16px`–`20px` | `12px` | `8px` |
| **Ticket térmico** | `320px` (impresión `80mm`) | 2 | `16px` | `8px` | Monoespaciada |

## Flujo de la demo y rutas

| Paso | Módulo | Pantallas de Penpot (`Design`) | Ruta Next.js (`apps/web/app/`) | Endpoints (`apps/api`) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Login con PIN** | `Login / Desktop 01–04`, `Login / Mobile 01–04` | `/login` | `GET /api/profiles`, `POST /api/profiles/pin-login` |
| 2 | **Cajas, mesas y turno** | `Mesas / Desktop 01–03`, `Mesas / Mobile 01–02` | `/cash-registers` | `GET /api/cash-registers`, `POST /api/cash-registers`, `POST /api/cash-shifts/open` |
| 3 | **Catálogo** | `Bebidas / Desktop 01–02`, `Bebidas / Mobile 01` | `/drinks` | `GET /api/drinks`, `POST /api/drinks`, `PATCH /api/drinks/:id` |
| 4 | **POS y carrito** | `Cashier / Desktop 01–02`, `Cashier / Mobile 01–02` | `/pos` | `GET /api/drinks?available=true`, `GET /api/orders` |
| 5 | **Cobro y ticket** | `Pagos / Desktop 01–02`, `Pagos / Mobile 01`, `Thermal Print Ticket 80mm` | `/pos` (modal + vista de impresión) | `POST /api/orders` |
