# Atomic Design Component Map (Penpot → `apps/web`)

## 01 · Atoms (`apps/web/components/ui/`)

Install via `pnpm --filter @pos/web exec shadcn add <component>`:

| Penpot Component | Shadcn / Base UI Target | Notes |
| :--- | :--- | :--- |
| `Atom / Button / *` | `button` (already installed) | Variants: `default` (orange `#F94E18`), `secondary`, `outline`, `ghost`, `destructive` |
| `Atom / Badge / *` | `badge` | Add `success`, `warning`, `info` semantic variants |
| `Atom / Input / *` | `input`, `label`, `textarea` | Used with `react-hook-form` + `@hookform/resolvers/zod` |
| `Atom / Switch / *` | `switch` | Used for `bars.isActive` and `drinks.isAvailable` |
| `Atom / Qty Stepper` | `components/pos/qty-stepper.tsx` | Touch-friendly `- qty +` control (`28×28` / `36×36`) |
| `Atom / Icon / *` (18 icons) | `lucide-react` | `LayoutGrid`, `Utensils`, `Receipt`, `Flame`, `Package`, `BarChart3`, `Settings`, `Search`, `Banknote`, `CreditCard`, `QrCode`, `Printer`, `AlertTriangle`, `CheckCircle2`, `Info`, `XCircle`, `ShoppingBag`, `Plus` |

## 02 · Molecules (`apps/web/components/pos/` & `features/*/presentation/`)

| Penpot Component | Target File (`apps/web/`) | Data / Contract (`@pos/shared`) |
| :--- | :--- | :--- |
| `Molecule / Alert / *` | `components/ui/alert.tsx` + `sonner` | Feedback banners & toasts |
| `Login / Cashier Selector & Dropdown` | `features/auth/presentation/components/cashier-selector.tsx` | `GET /api/profiles` |
| `Login / PIN Input & Numeric Keypad` | `features/auth/presentation/components/pin-keypad.tsx` | `pinLoginSchema` (`4–6` digits) |
| `Mesas / Card Mesa & Card Barra` | `features/bars/presentation/components/bar-card.tsx` | `GET /api/bars` (`openShift` status) |
| `Mesas / Modal Crear Barra` | `features/bars/presentation/components/create-bar-dialog.tsx` | `createBarSchema` + `meta.maxBars` |
| `Bebidas / Card Bebida (Admin)` | `features/drinks/presentation/components/drink-admin-card.tsx` | `PATCH /api/drinks/:id` (`isAvailable`) |
| `Bebidas / Modal Nueva Bebida` | `features/drinks/presentation/components/create-drink-dialog.tsx` | `createDrinkSchema` |
| `Cashier / Menu Item Card` | `features/orders/presentation/components/menu-item-card.tsx` | Adds drink to Zustand cart store |
| `Cashier / Cart Line Item` | `features/orders/presentation/components/cart-line-item.tsx` | Quantity +/- & remove |

## 03 · Organisms & Templates

| Penpot Component / View | Target File (`apps/web/`) | State / Integration |
| :--- | :--- | :--- |
| `Sidebar Navigation Drawer` | `components/layout/pos-sidebar.tsx` | Shared across `/bars`, `/drinks`, `/pos` |
| `Cashier / Checkout Cart Panel` | `features/orders/presentation/components/checkout-panel.tsx` | Zustand `useCartStore` |
| `Pagos / Modal Cobro (4 Métodos)` | `features/orders/presentation/components/payment-modal.tsx` | `createOrderSchema` (`cash`, `transfer`, `card`, `qr`) + change calc |
| `Pagos / Modal Venta Exitosa` | `features/orders/presentation/components/payment-success-modal.tsx` | Displays `ticketNumber` + print trigger |
| `Template / Thermal Print Ticket 80mm` | `features/orders/presentation/components/thermal-receipt.tsx` | `window.print()` with `@media print` `80mm` layout (`JetBrains Mono`) |
