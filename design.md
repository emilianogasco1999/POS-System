# Tano - Sistemas para bar — Diseño

> Guía de diseño de la interfaz. Fuente: archivo de Penpot **`POS - System`**, extraído el 2026-12-10.
> **Fuente de verdad:** las páginas `Design` (pantallas) y `Components` (biblioteca). `NO TOCA - BASE` es la base inicial de la que salieron ambas; se usa solo como respaldo para crear pantallas nuevas.
> Especificación técnica de tokens y componentes: [`apps/web/.design/`](./apps/web/.design/README.md).
> Producto: [`product.md`](./product.md) · Arquitectura: [`architecture.md`](./architecture.md) · Planificación: [`planning.md`](./planning.md).

## 1. Marca

| Elemento | Valor |
|---|---|
| Nombre | **Tano** (nombre corto en la interfaz) |
| Nombre completo | **Tano - Sistemas para bar** (títulos, metadatos, pie de página) |
| Color primario | Naranja `#F94E18` (el que pintan las pantallas de `Design`) |
| Primario en hover | `#EA580C` (`orange.600`) |
| Tipografía | **Inter Tight** |
| Personalidad | Directa, rápida, legible en un bar con poca luz y mucho movimiento |

**Logo:** las pantallas ya muestran "Tano", pero el ícono de marca es el de la base. Pendiente: diseñar el logo de Tano.

## 2. Principios de interfaz

1. **Velocidad en el mostrador.** Las acciones frecuentes (agregar producto, cobrar) se resuelven en uno o dos toques.
2. **Táctil primero.** Objetivos de toque grandes (`Qty Stepper` de `36×36` en escritorio/tablet) y teclado numérico para el PIN.
3. **Estado visible.** Mesas, cajas y comandas muestran su estado con color y badge (disponible, ocupada, en preparación, lista).
4. **Semántica consistente.** Verde = éxito o disponible · Ámbar = atención o pendiente · Rojo = error o anulado · Azul = información.
5. **Modo claro y oscuro.** Ambos temas están definidos en tokens.

## 3. Color

### 3.1 Semánticos (los que usa la interfaz)

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `background` | `#FAFAFA` | `#09090B` | Fondo de la aplicación |
| `foreground` | `#09090B` | `#FAFAFA` | Texto principal |
| `card` | `#FFFFFF` | `#18181B` | Tarjetas, paneles y modales |
| `primary` | `#F94E18` | `#F97316` | Acción principal, foco, selección |
| `primary-hover` | `#EA580C` | `#FB923C` | Hover de la acción principal |
| `secondary` / `muted` | `#F4F4F5` | `#27272A` | Superficies secundarias |
| `muted-foreground` | `#71717A` | `#A1A1AA` | Texto secundario |
| `accent` | `#FFF7ED` | `#7C2D12` | Resaltado suave (ítem activo) |
| `success` / `success-bg` | `#059669` / `#ECFDF5` | `#10B981` / `#18181B` | Cobro exitoso, disponible |
| `warning` / `warning-bg` | `#D97706` / `#FFFBEB` | `#F59E0B` / `#18181B` | Pendiente, demora |
| `destructive` / `destructive-bg` | `#DC2626` / `#FEF2F2` | `#EF4444` / `#18181B` | Error, anulación |
| `info` / `info-bg` | `#2563EB` / `#EFF6FF` | `#3B82F6` / `#18181B` | Información |
| `border` / `input` | `#E4E4E7` | `#27272A` | Bordes y campos |
| `ring` | `#F94E18` | `#F97316` | Anillo de foco |

### 3.2 Primitivos

Paletas Tailwind: `zinc` (neutros), `orange` (más `orange.brand` = `#F94E18`), `emerald`, `amber`, `red`, `blue` y `base` (blanco y negro). Valores completos en [`tokens.json`](./apps/web/.design/tokens.json).

## 4. Tipografía

Familia: **Inter Tight**. Para el ticket térmico se usa una monoespaciada (no definida en Penpot).

En las pantallas predominan tamaños compactos para el POS: 13 y 14 px semibold (600) en tarjetas y listas, y 11 a 12 px en metadatos. Los estilos de la tabla son la escala de referencia.

| Estilo | Peso | Tamaño / interlineado | Tracking | Uso |
|---|---|---|---|---|
| Heading/Display | 700 | 36 / 1.15 | −0.025em | Pantalla de login |
| Heading/H1 | 700 | 30 / 1.2 | −0.02em | Título de página |
| Heading/H2 | 600 | 24 / 1.25 | −0.015em | Título de sección |
| Heading/H3 | 600 | 20 / 1.3 | −0.01em | Título de tarjeta o modal |
| Heading/H4 | 600 | 16 / 1.4 | 0 | Subtítulo |
| Body/Large | 400 | 18 / 1.5 | 0 | Texto destacado |
| Body/Base | 400 | 14 / 1.5 | 0 | Texto general |
| Body/Small | 400 | 13 / 1.45 | 0 | Texto auxiliar |
| UI/Label | 500 | 14 / 1.4 | 0 | Etiquetas de formulario |
| UI/Button | 500 | 14 / 1.2 | 0 | Botones |
| UI/Caption | 500 | 12 / 1.35 | 0.01em | Badges, metadatos |
| POS/Price XL | 700 | 24 / 1.1 | −0.02em | Total del carrito |
| POS/Price MD | 700 | 16 / 1.2 | −0.01em | Precio de producto |

## 5. Espaciado, radios y bordes

- **Grilla base:** 8 px.
- **Espaciado:** `1`=4 · `2`=8 · `3`=12 · `4`=16 · `5`=20 · `6`=24 · `8`=32 · `10`=40 · `12`=48 (px).
- **Radios:** `none`=0 · `sm`=4 · `md`=6 · `lg`=8 · `xl`=12 · `2xl`=16 · `full`. El radio base (`--radius`) es **10 px**: es el más usado en las pantallas de `Design` (botones, campos y tarjetas).
- **Bordes:** `default`=1 px · `2`=2 px.

## 6. Layout y breakpoints

| Destino | Viewport | Columnas | Margen | Gutter |
|---|---|---|---|---|
| Escritorio / tablet | 1366 × 1024 | 12 | 24 px | 16 px |
| Móvil | 390 × 844 | 4 | 16–20 px | 12 px |
| Ticket térmico | 320 px (80 mm) | 2 | 16 px | 8 px |

Navegación: `Top Header Desktop` con barra lateral desplegable en escritorio y `Mobile Bottom Nav` en móvil.

## 7. Componentes

Biblioteca organizada con Atomic Design en la página `Components`:

| Tablero | Contenido |
|---|---|
| 00 · Foundations | Colores, tipografía, espaciado (Tailwind + shadcn) |
| 01 · Atoms | Botones (7 variantes), badges (8), controles, `Qty Stepper`, 18 íconos |
| 02 · Molecules | Alertas, tarjetas KPI, tarjetas de producto, filas de carrito |
| 03 · Organisms | Navegación y panel de cobro |
| 04 · Templates | Vista POS escritorio/tablet (1366 × 1024) y móvil (390 × 844) |
| 05 · Login | Selector de cajero, PIN, teclado numérico, marca |
| 06 · Cashier | Tarjeta de menú, pills de categoría, tarjetas de orden (en cocina / entregada) |
| 07 · Mesas y Barra | Tarjetas de mesa y de barra (disponible / ocupada), modal de nueva barra, paginación |
| 08 · Bebidas y Pagos | Tarjeta de bebida (admin), modal de nueva bebida, modal de cobro (4 métodos), modal de venta exitosa |
| Plantilla | Ticket térmico de 80 mm |

Mapa detallado de cada componente a su archivo en `apps/web`: [`components-map.md`](./apps/web/.design/components-map.md).

## 8. Pantallas existentes

Página `Design` (23 pantallas):

| Módulo | Escritorio (1366 × 1024) | Móvil (390 × 844) |
|---|---|---|
| Login | 01 PIN · 02 Selector de cajero · 03 Olvidé el PIN · 04 PIN enviado | Las mismas 4 |
| Cajero (POS) | 01 POS principal · 02 Barra lateral abierta | 01 Menú y órdenes · 02 Carrito y cobro |
| Pagos | 01 Cobro en efectivo y 4 métodos · 02 Venta exitosa y ticket | 01 Cobro y vuelto |
| Mesas | 01 Salón y barra · 02 Barra lateral abierta · 03 Modal nueva barra | 01 Salón y barra · 02 Modal nueva barra |
| Bebidas | 01 Catálogo · 02 Modal nueva bebida | 01 Catálogo |

Página `NO TOCA - BASE` (base inicial y respaldo, no se edita): tableros `Cashier`, `Table`, `History`, `Report` y `Supply` (1366 × 1024), con la paleta original (`#FE4E10`). Se consulta para diseñar pantallas que todavía no existen en `Design`, como historial de ventas, reportes y stock.

## 9. Brechas de diseño frente al alcance

Pantallas que el alcance de [`planning.md`](./planning.md) necesita y que Penpot todavía no tiene:

| Necesidad | HU | Prioridad | Base reutilizable |
|---|---|---|---|
| Catálogo general (comidas, categorías, estación barra/cocina) | HU-0.3 | Alta | `Bebidas / Catálogo`, `Category Pill` |
| Nota por ítem en el carrito | HU-1.1 | Alta | `Cart Line Item` |
| Apertura y cierre de caja con arqueo ciego | HU-1.3 | Alta | `Modal Crear Barra`, `Card/KPI Stat` |
| Ingresos y egresos de caja | HU-1.4 | Alta | Modales existentes |
| Roles y permisos editables | HU-1.5 | Alta | — |
| Reporte del día | HU-1.7 | Alta | `Card/KPI Stat`, base `Report` |
| Carta QR pública y carrito web (móvil) | HU-2.1, HU-2.2 | Alta | `Card/Product Mobile`, `Checkout Cart Panel` |
| Bandeja de pedidos entrantes | HU-2.3 | Alta | `Order Card` |
| Cobro con QR de Mercado Pago (QR en pantalla, esperando pago) | HU-3.2 | Alta | `Modal Cobro (4 Métodos)` |
| Pantalla de comandas por estación | HU-4.3 | Alta | `Order Card (Cooking / Delivered)` |
| Funcionalidad bloqueada por plan (invitación a Premium) | HU-0.5 | Alta | `Alert/Info` |
| Panel del superadministrador | HU-R.1 | Media | — |
| Marca Tano (logo) | — | Alta | `Login/Brand Mark` |

## 10. Diferencias pendientes

### 10.1 Dentro de Penpot

| Tema | Estado |
|---|---|
| Marca anterior ("NovaPOS") en `Design` y `Components` | ✅ Reemplazada por "Tano" el 2026-12-10 (25 textos). En el login, el pie quedó como "©2026 Tano. Todos los derechos reservados." para que no se corte; el ticket dice "TANO BAR". |
| Token de marca | ✅ Agregado `orange.brand` = `#F94E18` en `Tailwind/Primitives`. `semantic.primary` y `semantic.ring` apuntan a `{orange.brand}` y `semantic.primary-hover` a `{orange.600}` (`#EA580C`). |
| Radio base | ✅ Agregado `radius.base` = 10 en `Tailwind/Primitives`. |
| Átomos de `Components` | ⚠️ `Button/Primary` y `Badge/Primary` siguen pintados con `#EA580C`: sus rellenos no están vinculados al token. Pendiente: aplicarles `semantic.primary`. |
| Logo | ⚠️ El ícono de marca (`%`) sigue siendo el de la base. Pendiente de diseño. |

### 10.2 Entre Penpot y el código

| Tema | Penpot (`Design`) | Código (`apps/web`) | Acción |
|---|---|---|---|
| Color primario | `#F94E18` | `#F94E18` en `app/globals.css` | ✅ Alineado |
| Radio base | 10 px | `--radius: 0.625rem` (10 px) | ✅ Alineado |
| Hover del primario | `#EA580C` | No definido (`--primary-hover` no existe en `globals.css`) | Agregarlo desde `tokens.css` (MVP1) |
| Tipografía | Inter Tight | `Inter` (`next/font/google`) en `app/layout.tsx` | Cambiar a `Inter_Tight` (MVP1) |
| Monoespaciada | No definida | `Geist_Mono` | Decidir una para el ticket |
