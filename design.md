# Tano - Sistemas para bar — Diseño

> Guía de diseño de la interfaz. Fuente: archivo de Penpot **`POS - System`**, extraído el 2026-12-10.
> **Fuente de verdad:** las páginas `Design` (pantallas) y `Components` (biblioteca). `NO TOCA - BASE` es la base inicial de la que salieron ambas; se usa solo como respaldo para crear pantallas nuevas.
> Especificación técnica de tokens y componentes: [`apps/web/.design/`](./apps/web/.design/README.md).
> **Versión 2 (2026-12):** el rediseño unificado vive en la sección [Versión 2](#versión-2-rediseño-unificado) y **prevalece sobre las secciones 1 a 7 donde difieran**. Esas secciones se conservan como referencia del archivo de Penpot (v1).
> Producto: [`product.md`](./product.md) · Arquitectura: [`architecture.md`](./architecture.md) · Planificación: [`planning.md`](./planning.md).

## Versión 2: rediseño unificado

Objetivo: **un solo estilo en toda la app**. Ninguna vista define su propio radio, altura, color ni sombra: todo sale de los tokens (`apps/web/app/globals.css`, [`.design/tokens.css`](./apps/web/.design/tokens.css)) y de los primitivos de `apps/web/components/ui/`. Si una vista necesita algo que no existe, se agrega al sistema, no a la vista.

### V2.1 Dirección

| | |
|---|---|
| Producto | POS web para bares: cobra, cierra la caja y vende por su propia carta QR y WhatsApp |
| Carácter | Rápido, exacto, de barra. Legible con poca luz y mucho movimiento |
| Mundo | La barra de noche y el ticket térmico de 80 mm |
| Momentos | Donde la pantalla tiene color y detalle: la venta exitosa con su ticket, los gráficos de reportes y las fotos de productos. El resto es chrome quieto |
| Detalle propio | Números de ticket en monoespaciada y borde dentado de ticket, solo donde corresponde |

### V2.2 Reglas de estilo

1. **Superficies neutras.** Fondos, tarjetas, bordes y texto salen de la rampa zinc. El color vive en el acento, los estados y los momentos.
2. **Un acento.** El naranja marca la acción principal, la selección y el dato que importa. Nunca decora.
3. **Tres roles de texto.** `foreground` (principal), `muted-foreground` (secundario), `faint` (meta, deshabilitado).
4. **Sin ornamento.** No hay degradados de color, brillos, sombras de color, emojis, etiquetas en mayúsculas con tracking ancho ni animaciones en bucle.
5. **Íconos.** Lucide, 16 px (18 px en navegación), trazo 1.5, color del rol de texto.
6. **Copy.** Etiquetas cortas en minúscula normal (sentence case), sin signos de exclamación y sin punto final en textos cortos.
7. **Dos temas.** Claro y oscuro en todas las vistas, sin colores fijos: solo tokens.

### V2.3 Color

Se mantienen los semánticos de la v1 (§3.1) y se agrega:

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `faint` | `#A1A1AA` | `#71717A` | Texto meta y deshabilitado (tercer rol) |
| `primary-ink` | `#C2410C` | `#FB923C` | Acento usado **como texto** o ícono sobre superficie (5.2:1 sobre blanco) |
| `success-ink` / `warning-ink` / `info-ink` / `destructive-ink` | `#047857` / `#B45309` / `#1D4ED8` / `#B91C1C` | `#34D399` / `#FBBF24` / `#60A5FA` / `#F87171` | Texto de un estado sobre su fondo suave |
| `success-bg` / `warning-bg` / `info-bg` / `destructive-bg` | `#ECFDF5` / `#FFFBEB` / `#EFF6FF` / `#FEF2F2` | El color al 14% sobre `card` | Fondo suave de un estado (badge, aviso) |

Cada estado son tres piezas: el color pleno (punto o relleno), el fondo suave y la tinta para el texto. Nunca se usan `emerald-*`, `amber-*`, `sky-*` ni `red-*` sueltos en una vista.

**Excepción de contraste, a revisar:** el texto blanco sobre el naranja de marca `#F94E18` llega a 3.4:1, por debajo de 4.5:1. Se acepta en botones de 14 px o más, porque es el color definido en Penpot; el acento usado como texto siempre usa `primary-ink`.

### V2.4 Tipografía

Inter Tight. Pesos 400 y 500; 600 solo para títulos y totales. No se usan 700 a 900.

| Tamaño | Uso |
|---|---|
| 11 | Metadatos mínimos |
| 12 | Captions, badges |
| 13 | Listas densas |
| 14 | Texto general, botones, campos |
| 16 | Título de sección |
| 20 | Título de modal |
| 24 | Título de página |
| 32 | Display (login) |

Importes y cantidades con `tabular-nums` y un único formato en la pantalla. Monoespaciada (`font-mono`, Geist Mono) para números de ticket, atajos de teclado (`kbd`) y el ticket térmico.

### V2.5 Espaciado y alturas

- **Grilla de 4 px.** Márgenes, rellenos y separaciones son múltiplos de 4.
- **Espacio que agrupa:** 8 dentro de un grupo, 24 entre grupos. Página: 16 en móvil, 24 en escritorio. Tarjetas: 16 en densas, 20 en generales.
- **Alturas de control:** `xs` 24 · `sm` 32 · `default` 36 · `lg` 44 · `xl` 48 (botón de cobrar). Campos de formulario: 40. Filas de navegación: 36. Filas de lista táctil: 48.

### V2.6 Radios y bordes

| Elemento | Radio | Clase |
|---|---|---|
| Botones, campos, selects | 10 | `rounded-lg` |
| Tarjetas | 14 | `rounded-xl` |
| Paneles, diálogos, drawer | 18 | `rounded-2xl` |
| Badges | 6 | `rounded-md` |
| Avatares y puntos de estado | completo | `rounded-full` |

El radio interno es el externo menos el relleno que los separa, nunca menos de 4. Bordes de 1 px (`border-border`); el de 2 px queda para la selección.

### V2.7 Elevación y movimiento

- **Elevación:** las tarjetas no llevan sombra, solo borde. Solo flotan los diálogos, popovers y el drawer, con una sombra neutra suave. En oscuro, la profundidad sale del escalón de superficie.
- **Movimiento:** se anima color, fondo, borde, opacidad y transform; nunca medidas ni `transition-all`. Duraciones `--duration-fast` (120 ms) y `--duration-base` (200 ms) con `--ease-ui`. Al presionar, `translate-y-px`. Sin `hover:scale` en tarjetas.
- **Foco:** anillo visible (`ring-ring`) en todo elemento interactivo.

### V2.8 Shell

- **Escritorio (`lg`, desde 1024 px):** barra lateral fija de 248 px con la marca y la navegación, y una barra superior de 56 px con el título de la página, la insignia del turno, las acciones y el selector de tema. El contenido ocupa el resto.
- **Móvil y tablet (menos de 1024 px):** barra superior con botón de menú y un drawer con la misma navegación.
- **Navegación agrupada:** Operación (Caja, Pedidos web, Turnos, Cajas) · Catálogo (Productos) · Gestión (Reportes, Equipo y Roles, Configuración) · Salón, solo Premium (Mesas, Barra, Cocina). Se filtra por permisos como hoy.
- **Cajero activo** y salir de sesión al pie de la barra lateral.

### V2.9 Patrones de vista

| Patrón | Regla |
|---|---|
| Encabezado de página | Título (24, 600), descripción opcional en `muted-foreground` y acciones a la derecha |
| Estado | `Badge` con punto + etiqueta, siempre con las variantes `success`, `warning`, `info`, `destructive` |
| Listas | Fila de 48 con separador de 1 px, acciones a la derecha, sin tarjeta por fila salvo que la fila sea una acción |
| Formularios | Etiqueta arriba, campo de 40, error debajo en `destructive-ink`; cierre con confirmación si hay datos cargados |
| Diálogos | Título, cuerpo y pie con acciones alineadas a la derecha; la principal a la derecha del todo |
| Tarjeta de cifra | Etiqueta, cifra grande y variación con su comparación. Sin minigráficos de relleno |
| Estado vacío | Un ícono de línea, una frase y una acción |
| Avisos | Fondo y tinta del estado (`*-bg`, `*-ink`), nunca colores sueltos |
| Notificaciones | Abajo, con cierre manual |

### V2.10 Cómo se migra una vista

1. Auditar con `/unslop` y listar los signos de la vista.
2. Reemplazar clases sueltas (radios, alturas, colores, sombras) por los primitivos y tokens de arriba.
3. Pasar el checklist de `/unslop` y verificar en claro y oscuro, en móvil y escritorio.
4. Anotar la vista en la tabla de abajo y actualizar [`components-map.md`](./apps/web/.design/components-map.md).

### V2.11 Estado de la migración

| Vista | Estado |
|---|---|
| Tokens y primitivos (`button`, `badge`, `input`, `textarea`) | Hecho |
| Shell (sidebar fija en `lg`, drawer debajo) | Hecho |
| `/pos` y diálogos de cobro | Pendiente |
| `/incoming`, `/cash-shifts`, `/cash-registers` | Pendiente |
| `/products`, `/roles`, `/settings`, `/reports` | Pendiente |
| `/tables`, `/kds/*` | Pendiente |
| `/login`, `/platform/*` | Pendiente |
| Landing y carta pública `/m/[slug]` | Pendiente |

---

# Versión 1 (Penpot, referencia)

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
| Hover del primario | `#EA580C` | `--primary-hover: #ea580c` (`:root`) y `#fb923c` (`.dark`) en `app/globals.css` | ✅ Alineado |
| Tipografía | Inter Tight | `Inter_Tight` (`next/font/google`) en `app/layout.tsx` | ✅ Alineado |
| Monoespaciada | No definida | `Geist_Mono` | Decidir una para el ticket |
