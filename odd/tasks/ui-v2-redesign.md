# Rediseño UI v2 de toda la app (un solo estilo)

Objetivo: aplicar `/unslop` vista por vista a `apps/web` para que todas las pantallas compartan un único estilo, y documentarlo como v2 en `design.md` y `apps/web/.design/`.
Rama: `feat/ui-v2-redesign` · Entrega: `ask-on-risk` (un commit por vista o grupo; el forecast supera 400 líneas, la estrategia de cadena se pregunta al publicar) · Runner: `tsc --noEmit` + `eslint` (web), Vitest (`apps/api`, sin cambios esperados) · Verificación visual: capturas antes y después por vista.

## Specs

- **S1 Vista por vista.** "Apliquemos unslop vista por vista". Cada vista se rediseña con `/unslop` (auditoría, dirección, nueve pasadas, checklist).
- **S2 Documentar v2.** "documentemos v2 para el nuevo rediseño en @design.md y @apps/web/.design/". Se actualizan `design.md` y `apps/web/.design/` (tokens, componentes, mapa) con la v2.
- **S3 Un solo estilo.** "la idea es que no tenga diseños distintos en cada vista, sino que sea todo un solo estilo homologo". Mismos tokens, primitivos y patrones en todas las pantallas.
- **S4 Prioridad.** "Me interesa rehacer la UI de los paneles administrativos a nivel cajero, administrador mas que la landing page." Cajero y administrador primero; la landing y la carta pública al final, con piezas compartidas de la app.
- **S5 (supuesto) Solo presentación.** El rediseño no cambia comportamiento, rutas, permisos ni atajos de teclado del POS (`↑↓←→`, `Espacio`, `Ctrl+Enter`). Supuesto, no pedido textualmente.
- **S6 (supuesto) Dos temas.** Claro y oscuro siguen soportados en todas las vistas (`design.md` §2.5).

## Tasks

- [x] T1 · S2,S3 · inline · Dirección v2, tokens, primitivos `ui/` (button, badge, input, textarea) y documentación v2 (`design.md`, `.design/`) · tsc y eslint limpios; verificado en navegador (oscuro) · commit: ver git log
- Decisión del shell tomada: sidebar fija en escritorio (`lg`), drawer en móvil y tablet.
- [x] T2 · S1,S3 · inline · Shell: sidebar fija 248 px en `lg`, drawer debajo, navegación agrupada, `ShiftEndReminder` y `NewWebOrderAlert` con tokens · tsc limpio; verificado en navegador (1440 y 820 px, claro) · commit: ver git log
- [x] T3 · S1,S4 · inline · Cajero: `/pos`, diálogos de cobro (`mp-qr-dialog`, `pin-override-dialog`), primitivo de diálogo, `Kbd` y `Select` · tsc limpio, sin errores de lint nuevos; verificado en navegador (1440 px, claro y oscuro, carrito y modal de cobro) · commit: ver git log
- [x] T4 · S1,S4 · inline · Cajero: `/incoming`, `/cash-shifts`, `/cash-registers` y sus componentes · tsc limpio, lint igual que HEAD (4 problemas heredados); verificado en navegador (1440 px, claro) · commit: ver git log
- [x] T5 · S1,S4 · inline · Administrador: `/products`, `/roles`, `/settings`, `/reports` · tsc limpio, lint igual que HEAD; verificado en navegador `/products` y `/reports` (1440 px, claro) · commit: ver git log
- [x] T6 · S1 · inline · Premium: `/tables`, `/kds/bar`, `/kds/kitchen` y sus componentes · tsc limpio, lint igual que HEAD (1 error heredado); verificado en navegador `/tables` y `/kds/bar` (1440 px, claro) · commit: ver git log
- [x] T7 · S1 · inline · Acceso y plataforma: `/login`, `/platform/*` · tsc limpio, lint igual que HEAD (1 error heredado); verificado en navegador `/login` (paso del PIN) y `/platform/login` (1440 px, claro) · commit: ver git log
- [ ] T8 · S1,S4 · inline · Landing y carta pública `/m/[slug]` con piezas compartidas · commit: —

Ruta: todas inline. Sin razón de escritor delegado por ahora (las vistas comparten primitivos y tokens, no son unidades independientes). Se reevalúa si T3 a T7 se paralelizan una vez cerrada T1.

## Log

- **L1 (2026-12-16)** Usuario: "Me interesa rehacer la UI de los paneles administrativos a nivel cajero, administrador mas que la landing page. Podriamos planificar un rediseño de UI de toda la app siguiendo el estilo de la home o utilizar /unslop para homologar la app + modelos presentados en la home"
- **L2 (2026-12-16)** Usuario: "me parece una excelente idea. Apliquemos unslop vista por vista, tambien documentemos v2 para el nuevo rediseño en @design.md y @apps/web/.design/ , la idea es que no tenga diseños distintos en cada vista, sino que sea todo un solo estilo homologo"
- **2026-12-16** Contexto: el POS real tiene barra superior de 64 px con drawer de 11 ítems, buscador sin pastillas de categoría y panel "Orden Actual"; la landing mostraba una sidebar y pastillas que no existen. Fuente de diseño actual: Penpot (`design.md`), primario `#F94E18`, Inter Tight, radio base 10 px.
- **2026-12-16** Usuario: "sidebar fija en escritorio con drawer en movil y tablet". Decidido para T2.
- **2026-12-16** T1: tokens v2 en `globals.css` (faint, primary-ink, pares `*-bg`/`*-ink`, movimiento), primitivos con alturas `xs/sm/default/lg/xl`, radio de control 10, `Badge` con variantes de estado. Excepción de contraste documentada: blanco sobre `#F94E18` = 3.4:1. Falta un primitivo `Select` (el `<select>` nativo de la landing tiene otro estilo).
- **2026-12-16** T2: capturas antes/después de `/pos` con la demo local (`demo@tano.local`). Pendiente heredado (no tocado): error de lint `react-hooks/set-state-in-effect` en `pos-shell.tsx`, ya existía en HEAD. Observación para T3: con la sidebar el grid de `/pos` queda más angosto y los atajos de teclado se envuelven; se resuelve en la pasada de `/pos`.
- **2026-12-16** T3: tarjeta de producto sin recuadro de ícono (foto solo si hay `imageUrl`), precio en foreground y acento solo en selección, panel de orden fijo de 360 px, línea del carrito en dos filas, textos en minúscula normal sin signos de exclamación, atajos como `Kbd`, estados con tokens. No se probó: el cobro real (confirmar venta), la impresión del ticket ni el QR de Mercado Pago, solo se revisó su estilo. Errores de lint heredados en `app/pos/page.tsx` (2) y `pin-override-dialog.tsx` (1), ya existían en HEAD.
- **2026-12-16** T4: estados de pedido web con tokens (`warning/info/success/destructive`), número de ticket en mono, importes con `tabular-nums`, encabezados de sección sin mayúsculas ni tracking, segmentados con radios anidados (10/6), `<select>` nativo reemplazado por `Select`, textos en minúscula normal y `…`, tarjeta de caja con badge `Disponible`. No se probó: abrir/cerrar turno, movimientos de caja, edición de pedido, modo oscuro de estas pantallas. Lint: mismos 4 problemas heredados que HEAD.
- **2026-12-16** T5: tarjeta de producto sin recuadro de ícono y con precio en foreground, segmentados con radios anidados, `<select>` de `/roles` reemplazados por `Select`, tablas sin encabezados en mayúsculas, pesos 400/500 (600 solo en títulos y cifras), títulos en minúscula normal (también "Equipo y roles" en la barra lateral). No se probó visualmente: `/roles`, `/settings`, modo oscuro ni los diálogos de alta/edición.
- **2026-12-16** T6: mesas libres/ocupadas siguen distinguiéndose por borde punteado/sólido, etiqueta e ícono (no solo color), ahora con `accent` y tokens; las fichas de mesa ocupan toda su celda de la grilla (`w-full`, antes quedaban de ancho desigual); comandas con borde de urgencia por token (`warning`/`destructive`) y sin sombra; badges de preparación y "Listos recientemente" con tokens; `Select` en el diálogo de mover ítems. Los tamaños grandes de la cocina/barra se mantienen a propósito (se leen de lejos). No se probó: `/kds/kitchen`, diálogos de dividir cuenta y mover ítems, modo oscuro.
- **2026-12-16** T7: el panel naranja del login (con tarjeta de vidrio, píldora "En línea" inventada y tarjetas blancas) se reemplazó por un panel neutro con la marca, el titular tomado de los tres puntos que ya mostraba (cobros, salón, canales) y una lista simple; logo `T` en lugar de `P` en todas las pantallas; avatares de perfil neutros; teclado del PIN con radio de control. Plataforma con radios de tarjeta (14), pesos 400/500/600 y `Select` en los diálogos. No se probó: paso 1 del login (correo y contraseña), `/platform` con sesión, modo oscuro, vista móvil.
