# NovaPOS — Design System Specification (`.design`)

Single Source of Truth extracted directly from the Penpot file **`POS - System`** (pages `Components` and `Design`) to guide UI implementation in `apps/web` (Next.js 16 + React 19 + Tailwind v4 + Shadcn Base UI + Lucide Icons).

## Files in `.design/`

- [`tokens.json`](./tokens.json) — Raw Design Tokens (`Tailwind/Primitives`, `Shadcn/Semantic-Light`, `Shadcn/Semantic-Dark`, typography scale, spacing, border radius).
- [`tokens.css`](./tokens.css) — Ready-to-use CSS custom properties (`:root`, `.dark`, and Tailwind v4 `@theme inline` tokens).
- [`components-map.md`](./components-map.md) — Atomic Design mapping from Penpot `Components` (`00`–`08`) to `apps/web` components, Shadcn primitives, and `apps/api` endpoints.

## Responsive Breakpoints & Board Guides

| Target | Viewport | Columns | Margin | Gutter | Base Grid |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Desktop / Tablet** | `1366 × 1024` (`lg:`) | 12 cols | `24px` | `16px` | `8px` |
| **Mobile** | `390 × 844` (default) | 4 cols | `16px`–`20px` | `12px` | `8px` |
| **Thermal Receipt** | `320px` (`80mm` print) | 2 cols | `16px` | `8px` | Monospace |

## Demo User Flow & Next.js Route Map

| Step | Module | Penpot Views (`Design`) | Next.js Route (`apps/web/app/`) | API Endpoints (`apps/api`) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Cashier Login (PIN)** | `Login / Desktop 01–04`, `Login / Mobile 01–04` | `/login` | `GET /api/profiles`, `POST /api/profiles/pin-login` |
| 2 | **Bars & Tables + Shift** | `Mesas / Desktop 01–03`, `Mesas / Mobile 01–02` | `/bars` | `GET /api/bars`, `POST /api/bars`, `POST /api/cash-shifts/open` |
| 3 | **Drinks Catalog** | `Bebidas / Desktop 01–02`, `Bebidas / Mobile 01` | `/drinks` | `GET /api/drinks`, `POST /api/drinks`, `PATCH /api/drinks/:id` |
| 4 | **Cashier POS + Cart** | `Cashier / Desktop 01–02`, `Cashier / Mobile 01–02` | `/pos` | `GET /api/drinks?available=true`, `GET /api/orders` |
| 5 | **Checkout & Print Ticket** | `Pagos / Desktop 01–02`, `Pagos / Mobile 01`, `Thermal Print Ticket 80mm` | `/pos` (modal + print view) | `POST /api/orders` |
