# Mapa de componentes (Penpot → `apps/web`)

Componentes de la biblioteca local del archivo de Penpot `POS - System`, organizados con Atomic Design.

## 00 · Fundamentos

Tokens de color, tipografía, espaciado y radios: ver [`tokens.json`](./tokens.json) y [`tokens.css`](./tokens.css).

## 01 · Átomos (`apps/web/components/ui/`)

Instalación: `pnpm --filter @tano/web exec shadcn add <componente>`.

| Componente de Penpot | Destino shadcn / Base UI | Notas |
| :--- | :--- | :--- |
| `Button/Primary`, `Secondary`, `Outline`, `Ghost`, `Destructive`, `Success`, `Dark` | `button` (instalado) | Agregar variantes `success` y `dark`. `primary` usa `--primary` (`#F94E18`); en Penpot el átomo todavía pinta `#EA580C` porque su relleno no está vinculado al token (ver `design.md` §10). |
| `Badge/Default`, `Primary`, `Secondary`, `Outline`, `Success`, `Warning`, `Info`, `Destructive` | `badge` (instalado) | Agregar variantes semánticas `success`, `warning` e `info`. |
| `Atom/Qty Stepper` | `components/pos/qty-stepper.tsx` | Control táctil `- cant +` (`28×28` / `36×36`). |
| `Icon/*` (18 íconos) | `lucide-react` | `AlertTriangle`, `Printer`, `Plus`, `Utensils`, `ShoppingBag`, `QrCode`, `XCircle`, `Search`, `Package`, `Settings`, `BarChart3`, `Info`, `Flame`, `LayoutGrid`, `Receipt`, `CheckCircle2`, `CreditCard`, `Banknote`. |

## 02 · Moléculas (`components/pos/` y `features/*/presentation/`)

| Componente de Penpot | Archivo destino (`apps/web/`) | Datos / contrato (`@tano/shared`) |
| :--- | :--- | :--- |
| `Alert/Info`, `Success`, `Warning`, `Destructive` | `components/ui/alert.tsx` + `sonner` | Avisos y toasts. |
| `Card/KPI Stat` | `components/pos/kpi-card.tsx` | Reporte del día (HU-1.7). |
| `Card/Product Desktop`, `Card/Product Mobile` | `features/orders/presentation/components/product-card.tsx` | Producto del catálogo. |
| `Cart Item Row`, `Cashier/Cart Line Item` | `features/orders/presentation/components/cart-line-item.tsx` | Cantidad +/- y quitar. |
| `Cashier/Menu Item Card` | `features/orders/presentation/components/menu-item-card.tsx` | Agrega el producto al carrito (zustand). |
| `Cashier/Category Pill (Default / Active)` | `features/orders/presentation/components/category-pill.tsx` | Filtro por categoría. |
| `Cashier/Order Card (Cooking / Delivered)` | `features/orders/presentation/components/order-card.tsx` | Estado de preparación (base para comandas, HU-4.3). |
| `Login/Brand Mark` | `components/layout/brand-mark.tsx` | Marca Tano. |
| `Login/Cashier Selector`, `Login/Cashier Dropdown` | `features/auth/presentation/components/cashier-selector.tsx` | `GET /api/profiles`. |
| `Login/PIN Input Empty / Filled`, `Login/Numeric Keypad` | `features/auth/presentation/components/pin-keypad.tsx` | `pinLoginSchema` (4–6 dígitos). |
| `Login/Primary CTA` | `button` (variante `primary`, ancho completo) | — |
| `Mesas/Card Mesa (Disponible / Ocupada)` | `features/tables/presentation/components/table-card.tsx` | Mesas (Premium, HU-4.1). |
| `Mesas/Card Barra (Disponible / Ocupada)` | `features/cash-registers/presentation/components/cash-register-card.tsx` | `GET /api/cash-registers` (turno abierto). |
| `Mesas/Paginación` | `components/ui/pagination.tsx` | — |
| `Bebidas/Card Bebida (Admin)` | `features/drinks/presentation/components/drink-admin-card.tsx` | `PATCH /api/drinks/:id` (`isAvailable`). |

## 03 · Organismos, modales y plantillas

| Componente / vista de Penpot | Archivo destino (`apps/web/`) | Estado / integración |
| :--- | :--- | :--- |
| `Organism/Top Header Desktop` | `components/layout/pos-shell.tsx` | Compartido por `/cash-registers`, `/products`, `/pos`. |
| `Organism/Mobile Bottom Nav` | `components/layout/mobile-bottom-nav.tsx` | Navegación móvil. |
| `Organism/Checkout Cart Panel` | `features/orders/presentation/components/checkout-panel.tsx` | Store del carrito (zustand). |
| `Pagos/Modal Cobro (4 Métodos)` | `features/orders/presentation/components/payment-modal.tsx` | `createOrderSchema` (`cash`, `transfer`, `card`, `qr`) + cálculo de vuelto. |
| `Pagos/Modal Venta Exitosa` | `features/orders/presentation/components/payment-success-modal.tsx` | Muestra `ticketNumber` y dispara la impresión. |
| `Mesas/Modal Crear Barra` | `features/cash-registers/presentation/components/create-cash-register-dialog.tsx` | `createCashRegisterSchema` + límite `maxCashRegisters`. |
| `Bebidas/Modal Nueva Bebida` | `features/drinks/presentation/components/create-drink-dialog.tsx` | `createDrinkSchema`. |
| `Template/Thermal Print Ticket 80mm` | `features/orders/presentation/components/thermal-receipt.tsx` | `window.print()` con layout `@media print` de `80mm`. |

> Los nombres `drinks` y `bars` ya migraron a `Product` y `CashRegister`. Ver [`../../../planning.md`](../../../planning.md).

## v2 · Primitivos y componentes compartidos (rediseño unificado)

Los primitivos de `components/ui/` ya siguen la v2. Los componentes compartidos se crean cuando la primera vista que los necesita se migra, y las demás vistas los reutilizan. Detalle de reglas en [`../../../design.md`](../../../design.md) (sección "Versión 2").

| Pieza | Archivo destino (`apps/web/`) | Estado |
| :--- | :--- | :--- |
| `Button` (`xs` 24 · `sm` 32 · `default` 36 · `lg` 44 · `xl` 48, radio 10) | `components/ui/button.tsx` | Hecho |
| `Badge` (variantes `success`, `warning`, `info`, `destructive`, radio 6) | `components/ui/badge.tsx` | Hecho |
| `Input`, `Textarea` (40 de alto, borde visible, radio 10) | `components/ui/input.tsx`, `textarea.tsx` | Hecho |
| `AppShell` (barra lateral fija en `lg`, drawer debajo) | `components/layout/pos-shell.tsx` | Hecho |
| `PageHeader` (título, descripción, acciones) | `components/layout/page-header.tsx` | Pendiente |
| `StatusBadge` (punto + etiqueta con variante de estado) | `components/ui/status-badge.tsx` | Pendiente |
| `StatCard` (etiqueta, cifra, variación) | `components/ui/stat-card.tsx` | Pendiente |
| `ProductTile`, `CartLine` y `MenuRow` presentacionales, compartidos con la landing | `components/pos/`, `components/menu/` | Hecho |
| `EmptyState` | `components/ui/empty-state.tsx` | Pendiente |
| `Select` (nativo con el estilo de `Input`) | `components/ui/select.tsx` | Hecho |
| `Dialog` (radio 18, sin desenfoque, título 18/600) | `components/ui/dialog.tsx` | Hecho |
| `Kbd` (atajo de teclado en monoespaciada) | `components/ui/kbd.tsx` | Hecho |
