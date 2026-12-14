# Tano: guía de la demo

Qué hace el sistema hoy, qué incluye cada plan, qué no hace todavía y con qué usuarios recorrerlo. Estado: 2026-12-14, `main`.

## 1. Cómo se entra

1. **Negocio:** en `/login`, el bar se conecta con su email y contraseña. El dispositivo queda vinculado a ese bar.
2. **Perfil:** cada persona elige su perfil y entra con su PIN de 4 a 6 dígitos. El menú muestra solo lo que su rol permite.
3. **Superadministrador (equipo de Tano):** entra aparte, en `/platform/login`. No ve ni opera el POS de ningún bar.

## 2. Qué incluye cada plan

### Plan Estándar

| Funcionalidad | Qué hace |
|---|---|
| Perfiles con PIN | Cada persona entra con su PIN. Después de 5 PIN errados el perfil se bloquea unos minutos y el sistema lo avisa. |
| Roles editables | Seis roles base (Administrador, Encargado, Cajero, Mozo, Barra, Cocina) con permisos que se pueden ajustar, y roles nuevos. |
| Catálogo | Categorías y productos con precio, descripción, imagen, disponibilidad y estación (barra o cocina). Los productos se editan, se filtran por categoría y la categoría se elige en un selector con búsqueda. |
| Venta por mostrador | Se arma el pedido, se agregan notas por ítem y se cobra. |
| Medios de pago | Efectivo con cálculo de vuelto, tarjeta, transferencia y QR manual. |
| QR de Mercado Pago | Cobro con un QR por el monto exacto, que se confirma solo. Requiere vincular la cuenta de Mercado Pago en Configuración. |
| Ticket | Impresión y reimpresión del ticket de la venta. |
| Anulación con PIN | Anular una venta; si el perfil no tiene permiso, un supervisor la autoriza con su PIN. |
| Cajas y turnos | Apertura y cierre de caja con arqueo ciego: el cajero ve lo cobrado por transferencia, tarjeta y QR, pero no el efectivo ni el monto esperado. Quien tiene el permiso "Ver monto esperado" ve el resumen completo con el desglose por medio de pago. Al abrir se puede indicar la hora de fin de la jornada: un aviso (informativo, no cierra la caja) recuerda cerrar el turno y las cajas con jornada vencida se marcan en rojo. Ingresos y egresos de efectivo. Las cajas se renombran y se activan o desactivan (no se puede desactivar una con turno abierto). |
| Historial de turnos | Turnos cerrados con esperado, declarado y diferencia (faltante, sobrante o exacto). En el detalle: ventas por medio de pago y movimientos. |
| Reporte del día | Ventas por jornada (de 06:00 a 06:00): total, cantidad de ventas, ticket promedio, totales por medio de pago y los 10 productos más vendidos. |
| Carta QR pública | Carta en `/m/<slug>` con un QR para imprimir y poner en las mesas. |
| Pedidos por WhatsApp | El cliente arma su pedido en la carta y lo envía por WhatsApp; el pedido llega a "Pedidos web". |
| Bandeja de pedidos web | Lista compacta con filtros por tipo (retiro o delivery) y estado; el bar acepta o rechaza cada pedido y los aceptados se cobran como cualquier venta. Cada pedido se puede modificar (cantidades, quitar, cambiar o agregar productos) y tiene un botón de WhatsApp para hablar con el cliente con el mensaje ya escrito. Un aviso no modal avisa de los pedidos nuevos sin interrumpir la tarea. La pestaña "Historial" muestra todos los pedidos con filtros y fechas. |
| Avisos y formularios | Los avisos aparecen abajo y se cierran con una X. Cerrar un formulario con datos sin guardar pide confirmación. |

### Plan Premium

Todo lo del Estándar, más:

| Funcionalidad | Qué hace |
|---|---|
| Mesas | Salón con mesas por área. El mozo abre una mesa y va sumando consumos. |
| Cuentas con nombre | Cuentas abiertas sin mesa, por ejemplo "Cumple de Caro". |
| Mover consumos | Pasar ítems de una mesa o cuenta a otra. |
| Dividir la cuenta | Cobrar una mesa en partes, cada una con su medio de pago. |
| Comandas de barra y cocina | Cada ítem va a la pantalla de su estación; barra y cocina lo marcan listo y el mozo lo marca entregado. |

En un bar Estándar, Mesas, Barra y Cocina aparecen con candado y una invitación a pasar a Premium; la API también las rechaza.

El tope de cajas es un dato de cada bar (2 en el Estándar de prueba, 6 en el Premium). Hoy no depende del plan: lo define el superadministrador al dar de alta el bar.

Precios mensuales: Estándar $50.000 y Premium $70.000. Tope de administradores: Estándar 1, Premium 3; cuenta a todos los que hayan tenido el rol (activos o no) y se aplica tanto en la plataforma como dentro del bar.

### Plataforma (equipo de Tano)

| Funcionalidad | Qué hace |
|---|---|
| Panel de superadministrador | Listado de bares con plan, estado, perfiles y fecha de alta. |
| Alta de un bar | En un solo paso: negocio, acceso, plan (dos tarjetas con precio y contenido), tope de cajas, roles base, "Caja Principal" y primer Administrador con su PIN, que se puede generar automáticamente. |
| Administradores | Agregar administradores a un bar existente (con PIN generable), hasta el tope del plan; el detalle muestra "Administradores: N de M". En "Administrar" de cada perfil se cambia su rol (respeta el tope) o se activa/desactiva (al desactivarlo se desconecta de los dispositivos). |
| Suscripción | Por bar: cambiar plan, estado (Prueba, Activo, Pago vencido, Cancelado) y fechas de inicio y vencimiento. El vencimiento es solo informativo: marca "Vencido" en el detalle y el listado, pero no bloquea al bar. |
| Dar de baja | Pasa el bar a "Cancelado" (con confirmación): no puede iniciar sesión y su carta pública deja de mostrarse. No borra datos y se reactiva con "Reactivar". |
| Editar datos | Nombre, WhatsApp, tope de cajas (no menor a las cajas ya creadas) y notas internas. Bajar de plan conserva a los administradores existentes. |
| Blanqueo de PIN | PIN nuevo para cualquier perfil: lo desbloquea y lo desconecta de los dispositivos donde estaba en uso. |

## 3. Qué no hace todavía

- **Facturación electrónica ARCA:** no está; no se agrega por ahora.
- **Descuentos:** existe el permiso "Aplicar descuento", pero la venta no permite descuentos.
- **Stock:** no se controla stock ni se avisa faltante.
- **Gastos:** existen los permisos, pero no hay pantalla de gastos.
- **Reportes avanzados y exportación a Excel:** solo hay reporte del día.
- **Panel de plataforma completo:** no se puede suspender un bar, cambiarle el plan ni blanquear la contraseña del negocio desde el panel.
- **Mercado Pago real:** el cobro con QR está probado contra un simulador; falta la prueba con la cuenta sandbox de Mercado Pago. Los bares de prueba no tienen Mercado Pago vinculado.
- **WhatsApp:** el pedido se envía con un enlace de WhatsApp; no hay integración con la API de WhatsApp Business ni respuestas automáticas.
- **En línea:** corre solo en local; el despliegue está pendiente.

## 4. Usuarios de prueba

Contraseña de todos los negocios: `admin1234`.

### Premium: "Tano Bar Demo"

Acceso: `demo@tano.local` · Carta: `http://localhost:3000/m/bar-demo` · 12 mesas (Salón y Terraza), 4 ocupadas, y la cuenta "Cumple de Caro".

| Perfil | Rol | PIN | Qué ve |
|---|---|---|---|
| Lucía | Administrador | 123456 | Todo |
| Martín | Encargado | 222222 | Todo menos Configuración y Equipo y Roles |
| Sofi | Cajero | 333333 | Caja, Pedidos web, Cajas |
| Nico | Mozo | 444444 | Cajas, Mesas |
| Juli | Barra | 555555 | Cajas, Barra |
| Rami | Cocina | 666666 | Cajas, Cocina |

### Estándar: "La Esquina Cervecería"

Acceso: `estandar@tano.local` · Carta: `http://localhost:3000/m/cerveceria-estandar` · 1 caja, 25 productos.

| Perfil | Rol | PIN |
|---|---|---|
| Paula | Administrador | 123456 |
| Diego | Encargado | 222222 |
| Vale | Cajero | 333333 |

### Plataforma

Superadministrador: `superadmin@tano.local` / `superadmin1234` en `http://localhost:3000/platform/login`.

## 5. Recorrido sugerido (15 minutos)

1. **Estándar con Paula:** una venta en Caja con efectivo y vuelto → ticket → Pedidos web (aceptar uno) → Turnos (ver una diferencia de caja) → Reportes de un sábado → tocar Mesas para mostrar el candado Premium.
2. **Carta QR:** abrir `/m/cerveceria-estandar` en el celular, armar un pedido y enviarlo por WhatsApp.
3. **Premium con Lucía:** Mesas → abrir una mesa y sumar comida y bebida → mover un ítem a otra mesa → dividir la cuenta y cobrarla en partes.
4. **Comandas:** entrar con Juli (Barra) y Rami (Cocina) para marcar listo; volver con Nico (Mozo) y marcar entregado. Muestra cómo el menú cambia según el rol.
5. **Plataforma:** entrar como superadministrador, crear un bar nuevo en vivo, entrar con su Administrador y blanquear un PIN.

## 6. Antes de presentar

- `pnpm db:seed:demo` deja los dos bares de prueba como nuevos (unos segundos; no toca otros bares).
- Cerrar sesión en el navegador antes de empezar.
- Si aparecen los bares `verify-uno`, `verify-dos` o `bar-e2e-prueba` en el panel, son restos de las pruebas.
