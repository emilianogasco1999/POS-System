# Tano - Sistemas para bar — Planificación

> MVPs, historias de usuario (HU) y criterios de aceptación.
> Producto: [`product.md`](./product.md) · Arquitectura: [`architecture.md`](./architecture.md) · Diseño: [`design.md`](./design.md).
> Última actualización: 2026-12-10.

## 1. Contexto y restricciones

- **Equipo:** 1 desarrollador.
- **Objetivo inmediato:** presentar el proyecto en **1 semana** (fecha objetivo: 2026-12-17).
- **Implicancia:** la semana produce una **demo convincente** (MVP0 a MVP4 en versión reducida). Lo demás va al roadmap.

## 2. Formato de historia de usuario

Cada HU sigue este formato:

- **Rol:** para quién es.
- **Funcionalidad:** qué hace.
- **Finalidad:** para qué lo hace.
- **Criterios de aceptación:** escenarios verificables en formato *Dado / Cuando / Entonces*.

Cada HU indica el **plan** (Estándar, Premium o Plataforma) y su **prioridad** (Alta = entra en la semana, Media = roadmap cercano, Baja = roadmap).

## 3. Roadmap de MVPs

| MVP | Nombre | Objetivo | Día |
|---|---|---|---|
| — | Renombre a Tano | Producto, código y documentos con el nombre nuevo | ✅ Hecho (2026-12-10) |
| MVP0 | Cimientos | Seguridad multi-negocio, modelo general, estados del pedido, migraciones, plan | 1 |
| MVP1 | Núcleo Estándar | Catálogo, venta por mostrador, caja con movimientos, roles editables, reporte del día | 2 |
| MVP2 | Canales propios | Carta QR, pedido web y envío por WhatsApp, pedidos entrantes en el POS | 3 |
| MVP3 | Mercado Pago QR | Cobro con QR por monto y confirmación automática | 4 (riesgo) |
| MVP4 | Premium | Mesas y cuentas abiertas, comandas por estación | 5 |
| — | Demo | Reporte del día, datos demo creíbles | 6 |
| — | Cierre | Colchón, guion de la demo | 7 |
| MVP5 | Facturación ARCA | Módulo opcional | Roadmap |
| Roadmap | Varios | Stock simple por unidad, gastos, reportes avanzados con Excel, panel de superadministrador completo, despliegue en Vercel | Roadmap |

**Regla de recorte:** si MVP3 (Mercado Pago) se traba al final del día 4, se pasa al roadmap y se continúa con MVP4.

## 4. MVP0 — Cimientos

### HU-0.1 Sesión segura del negocio
- **Plan:** Plataforma · **Prioridad:** Alta
- **Rol:** dueño del negocio.
- **Funcionalidad:** iniciar sesión con email y contraseña y que el sistema recuerde mi negocio en ese dispositivo.
- **Finalidad:** que solo mi equipo acceda a mis datos.
- **Criterios de aceptación:**
  1. Dado un email y contraseña válidos, cuando inicio sesión, entonces recibo una sesión que identifica a mi negocio.
  2. Dada una petición a `/api/*` sin sesión, cuando llega a la API, entonces responde `401`.
  3. Dada una petición con la cabecera `x-tenant-id` de otro negocio, cuando llega a la API, entonces la cabecera se ignora y se usan los datos del negocio de la sesión.
  4. Dadas credenciales inválidas, cuando intento iniciar sesión, entonces veo un error genérico que no revela si el email existe.

### HU-0.2 Sesión de usuario operativo con PIN
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cajero.
- **Funcionalidad:** elegir mi nombre e ingresar mi PIN en un dispositivo del negocio.
- **Finalidad:** que cada venta y cada cierre de caja quede a mi nombre.
- **Criterios de aceptación:**
  1. Dado un dispositivo con sesión de negocio, cuando elijo mi usuario y escribo el PIN correcto, entonces entro al POS con mis permisos.
  2. Dado un PIN incorrecto, cuando lo envío, entonces veo un error y no entro.
  3. Dados 5 intentos fallidos seguidos, cuando intento otra vez, entonces el usuario queda bloqueado temporalmente.
  4. Dada una venta creada, cuando la consulto, entonces figura el usuario que la creó.

### HU-0.3 Catálogo general con categorías y estación
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** administrador.
- **Funcionalidad:** cargar productos (bebidas y comidas) dentro de categorías e indicar si se preparan en barra o en cocina.
- **Finalidad:** vender comida además de bebida y que cada pedido vaya a donde se prepara.
- **Criterios de aceptación:**
  1. Dado el catálogo, cuando creo un producto, entonces debo indicar nombre, precio, categoría y estación (`bar` o `kitchen`).
  2. Dadas las bebidas existentes de la demo, cuando se migra el esquema, entonces pasan a ser productos de la categoría "Bebidas" con estación `bar`, sin pérdida de datos.
  3. Dado un producto marcado como no disponible, cuando abro el POS, entonces no aparece para vender.

### HU-0.4 Estados del pedido
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** sistema (habilita MVP2 a MVP4).
- **Funcionalidad:** que un pedido pase por los estados `open`, `pending`, `paid` y `cancelled`.
- **Finalidad:** soportar pedidos web pendientes, mesas abiertas y cobros diferidos.
- **Criterios de aceptación:**
  1. Dada una venta de mostrador cobrada en el acto, cuando se confirma, entonces queda en `paid`.
  2. Dado un pedido web, cuando se crea, entonces queda en `pending`.
  3. Dado un pedido `paid`, cuando se intenta agregar un ítem, entonces la API lo rechaza.
  4. Dadas las ventas existentes `completed`, cuando se migra, entonces pasan a `paid`.

### HU-0.5 Plan del negocio y bloqueo de funcionalidades
- **Plan:** Plataforma · **Prioridad:** Alta
- **Rol:** superadministrador.
- **Funcionalidad:** asignar a cada negocio el plan Estándar o Premium.
- **Finalidad:** que cada negocio use solo lo que contrató.
- **Criterios de aceptación:**
  1. Dado un negocio Estándar, cuando su usuario abre "Mesas", entonces ve la funcionalidad bloqueada con una invitación a pasar a Premium.
  2. Dado un negocio Estándar, cuando llama a una ruta de la API de Mesas, entonces la API responde `403`.
  3. Dado un cambio de plan a Premium, cuando el usuario recarga, entonces Mesas queda habilitado.

### HU-0.6 Migraciones versionadas
- **Plan:** Plataforma · **Prioridad:** Alta
- **Rol:** desarrollador.
- **Funcionalidad:** aplicar los cambios de esquema con migraciones de Prisma versionadas.
- **Finalidad:** poder reconstruir y actualizar la base sin perder datos.
- **Criterios de aceptación:**
  1. Dado un clon limpio, cuando ejecuto las migraciones y el seed, entonces obtengo una base funcional con datos demo.
  2. Dado el repositorio, cuando lo reviso, entonces existe `apps/api/prisma/migrations/` con la migración inicial.
  3. Dado `pnpm install` en un clon limpio, cuando se ejecuta, entonces termina sin errores (builds de Prisma aprobados).

## 5. MVP1 — Núcleo Estándar

### HU-1.1 Venta por mostrador
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cajero.
- **Funcionalidad:** agregar productos al carrito, con una nota opcional por ítem, y cobrar.
- **Finalidad:** atender rápido en la barra.
- **Criterios de aceptación:**
  1. Dado un turno de caja abierto, cuando agrego productos y confirmo el cobro, entonces se crea una venta `paid` con número de ticket correlativo del negocio.
  2. Dado un ítem con nota "sin cebolla", cuando se imprime el ticket, entonces la nota aparece debajo del ítem.
  3. Dado que no hay turno abierto en la caja, cuando intento cobrar, entonces el sistema me pide abrir la caja.
  4. Dado un cambio de precio posterior, cuando reviso una venta anterior, entonces conserva el precio original.

### HU-1.2 Cobro en efectivo con vuelto
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cajero.
- **Funcionalidad:** ingresar el monto que entrega el cliente y ver el vuelto.
- **Finalidad:** evitar errores de cálculo.
- **Criterios de aceptación:**
  1. Dado un total de $8.500 y un monto recibido de $10.000, cuando confirmo, entonces veo un vuelto de $1.500.
  2. Dado un monto recibido menor al total, cuando intento confirmar, entonces el botón queda deshabilitado.

### HU-1.3 Apertura y cierre de caja con arqueo ciego
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cajero.
- **Funcionalidad:** abrir la caja con el efectivo inicial y cerrarla declarando el efectivo contado.
- **Finalidad:** controlar que el efectivo coincida con lo vendido.
- **Criterios de aceptación:**
  1. Dada una caja sin turno abierto, cuando la abro con $20.000, entonces queda un turno `open` con ese monto inicial.
  2. Dada una caja con turno abierto, cuando intento abrir otro, entonces la API lo rechaza.
  3. Dado un usuario sin el permiso "Ver monto esperado", cuando cierro la caja, entonces no veo el monto esperado antes de declarar.
  4. Dado el cierre, cuando declaro el efectivo, entonces se registran el esperado, el declarado, la diferencia y quién cerró.

### HU-1.4 Ingresos y egresos de caja
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** encargado.
- **Funcionalidad:** registrar un ingreso o egreso de efectivo con motivo (ej. pago a proveedor, cambio).
- **Finalidad:** que el arqueo refleje todo el movimiento de efectivo.
- **Criterios de aceptación:**
  1. Dado un turno abierto, cuando registro un egreso de $5.000 con motivo, entonces el efectivo esperado baja $5.000.
  2. Dado un movimiento sin motivo, cuando intento guardarlo, entonces veo un error de validación.

### HU-1.5 Roles con permisos editables
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** administrador.
- **Funcionalidad:** editar los permisos de cada rol y crear roles nuevos.
- **Finalidad:** adaptar el sistema a cómo trabaja mi equipo.
- **Criterios de aceptación:**
  1. Dado un negocio nuevo, cuando se crea, entonces tiene los roles base: Administrador, Encargado, Cajero, Mozo, Barra y Cocina.
  2. Dado el rol Cajero, cuando le quito "Anular venta", entonces un cajero ya no puede anular ventas (la API responde `403`).
  3. Dado el rol Administrador, cuando intento editarlo, entonces el sistema no lo permite.
  4. Dada una acción sensible sin permiso, cuando otro usuario con permiso ingresa su PIN, entonces la acción se autoriza y queda registrado quién autorizó.

### HU-1.6 Ticket impreso
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cajero.
- **Funcionalidad:** imprimir el ticket de la venta en una impresora térmica de 80 mm.
- **Finalidad:** entregar un comprobante al cliente.
- **Criterios de aceptación:**
  1. Dada una venta cobrada, cuando imprimo, entonces el ticket muestra negocio, número, fecha, ítems, total, medio de pago y la leyenda "Documento no válido como factura".
  2. Dado el diseño de 80 mm, cuando imprimo desde el navegador, entonces el ticket no se corta ni muestra la interfaz.

### HU-1.7 Reporte del día
- **Plan:** Estándar y Premium · **Prioridad:** Alta (día 6)
- **Rol:** dueño.
- **Funcionalidad:** ver las ventas del día por medio de pago y los productos más vendidos.
- **Finalidad:** saber cómo fue la jornada sin hacer cuentas.
- **Criterios de aceptación:**
  1. Dado un día con ventas, cuando abro el reporte, entonces veo el total vendido, la cantidad de ventas y el ticket promedio.
  2. Dado el reporte, cuando lo reviso, entonces veo el total por medio de pago y el ranking de los 10 productos más vendidos.
  3. Dadas ventas anuladas, cuando se calcula el reporte, entonces no se suman.

## 6. MVP2 — Canales propios

### HU-2.1 Carta QR pública
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cliente del bar.
- **Funcionalidad:** escanear un QR y ver la carta del bar en el celular.
- **Finalidad:** conocer los productos y precios sin pedir la carta.
- **Criterios de aceptación:**
  1. Dado un negocio con slug `bar-demo`, cuando abro `/m/bar-demo`, entonces veo sus productos disponibles agrupados por categoría, sin iniciar sesión.
  2. Dado un producto no disponible, cuando abro la carta, entonces no aparece.
  3. Dado el panel del negocio, cuando descargo el QR, entonces apunta a la URL de la carta.

### HU-2.2 Pedido web enviado por WhatsApp
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cliente del bar.
- **Funcionalidad:** armar un pedido desde la carta web y enviarlo al bar por WhatsApp.
- **Finalidad:** pedir para retirar o delivery sin llamar.
- **Criterios de aceptación:**
  1. Dado un carrito con productos, cuando completo nombre, teléfono y modalidad (retiro o delivery con dirección) y confirmo, entonces el pedido se guarda en Tano en estado `pending` **antes** de abrir WhatsApp.
  2. Dado un pedido guardado, cuando se abre WhatsApp, entonces el mensaje al número del negocio incluye número de pedido, ítems con cantidades y notas, total, modalidad y datos del cliente.
  3. Dado un delivery sin dirección, cuando intento confirmar, entonces veo un error de validación.
  4. Dado un negocio sin número de WhatsApp configurado, cuando se abre su carta, entonces se puede ver pero no pedir.

### HU-2.3 Pedidos entrantes en el POS
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** cajero.
- **Funcionalidad:** ver los pedidos web pendientes y aceptarlos o rechazarlos.
- **Finalidad:** no perder pedidos aunque el WhatsApp se pase por alto.
- **Criterios de aceptación:**
  1. Dado un pedido web nuevo, cuando estoy en el POS, entonces aparece en la bandeja de pedidos entrantes en menos de 15 segundos.
  2. Dado un pedido pendiente, cuando lo acepto, entonces pasa a `open` y queda listo para cobrar.
  3. Dado un pedido pendiente, cuando lo rechazo, entonces pasa a `cancelled`.

## 7. MVP3 — Mercado Pago QR

### HU-3.1 Vincular Mercado Pago
- **Plan:** Estándar y Premium · **Prioridad:** Alta
- **Rol:** administrador.
- **Funcionalidad:** cargar las credenciales de mi cuenta de Mercado Pago.
- **Finalidad:** cobrar con QR a mi cuenta.
- **Criterios de aceptación:**
  1. Dadas credenciales válidas, cuando las guardo, entonces el medio "QR Mercado Pago" queda habilitado en el POS.
  2. Dadas las credenciales guardadas, cuando consulto la configuración, entonces no se muestran completas.

### HU-3.2 Cobro con QR por monto
- **Plan:** Estándar y Premium · **Prioridad:** Alta (con riesgo)
- **Rol:** cajero.
- **Funcionalidad:** generar un QR de Mercado Pago por el total de la venta.
- **Finalidad:** cobrar sin cargar el monto a mano ni verificar el pago en otro celular.
- **Criterios de aceptación:**
  1. Dada una venta de $8.500, cuando elijo "QR Mercado Pago", entonces se muestra un QR por $8.500.
  2. Dado que el cliente paga, cuando Mercado Pago notifica el pago aprobado, entonces la venta pasa a `paid` sola y se ofrece imprimir el ticket.
  3. Dado un pago que no llega, cuando cancelo el intento, entonces puedo cobrar con otro medio y el intento queda `cancelled`.
  4. Dada la misma notificación recibida dos veces, cuando se procesa, entonces la venta no se cobra dos veces.

## 8. MVP4 — Premium

### HU-4.1 Mesas y cuentas abiertas
- **Plan:** Premium · **Prioridad:** Alta (versión reducida)
- **Rol:** mozo.
- **Funcionalidad:** abrir una mesa o cuenta con nombre e ir sumando consumos.
- **Finalidad:** cobrar al final sin anotar en papel.
- **Criterios de aceptación:**
  1. Dada una mesa libre, cuando la abro y agrego ítems, entonces la mesa queda ocupada con un pedido `open`.
  2. Dada una mesa ocupada, cuando la cobro, entonces el pedido pasa a `paid` y la mesa se libera.
  3. Dado el mapa de mesas, cuando lo abro, entonces distingo libres y ocupadas a simple vista.

### HU-4.2 Mover consumos y dividir cuenta
- **Plan:** Premium · **Prioridad:** Media
- **Rol:** mozo.
- **Funcionalidad:** pasar ítems de una mesa a otra y dividir la cuenta en partes.
- **Finalidad:** resolver cambios de mesa y grupos que pagan por separado.
- **Criterios de aceptación:**
  1. Dados ítems de la mesa 3, cuando los muevo a la mesa 5, entonces los totales de ambas se actualizan.
  2. Dada una cuenta de $30.000, cuando la divido en 3 partes iguales, entonces se generan 3 cobros de $10.000.

### HU-4.3 Comandas por estación
- **Plan:** Premium · **Prioridad:** Alta (versión reducida)
- **Rol:** cocina y barra.
- **Funcionalidad:** ver en pantalla los ítems a preparar de mi estación y marcarlos como listos.
- **Finalidad:** preparar en orden y avisar al mozo sin gritos ni papelitos.
- **Criterios de aceptación:**
  1. Dado un pedido con una cerveza y una hamburguesa, cuando se envía, entonces la cerveza aparece en la pantalla de barra y la hamburguesa en la de cocina.
  2. Dado un ítem en preparación, cuando lo marco listo, entonces el mozo lo ve como listo para llevar.
  3. Dada la pantalla de comandas, cuando la miro, entonces cada comanda muestra mesa o cliente, ítems, notas y tiempo de espera.

## 9. Roadmap (fuera de la semana)

| HU | Rol | Funcionalidad | Finalidad | Plan |
|---|---|---|---|---|
| HU-R.1 | Superadministrador | Panel para crear, suspender y cambiar el plan de los negocios | Gestionar clientes sin tocar la base | Plataforma — primera parte en planificación (HU-R.1a) |
| HU-R.2 | Administrador | Stock simple por unidad con alerta de faltante | No vender lo que no hay | Premium |
| HU-R.3 | Encargado | Registrar gastos por categoría | Conocer el resultado real | Premium |
| HU-R.4 | Dueño | Reportes avanzados y exportación a Excel | Analizar tendencias | Premium |
| HU-R.5 | Dueño | Facturación electrónica ARCA (MVP5) | Cumplir con la normativa fiscal | Módulo |
| HU-R.6 | Desarrollador | Despliegue en Vercel con Postgres gestionado | Tener la demo en línea | Plataforma |

Los criterios de aceptación del roadmap se escriben cuando la HU entra en planificación.

### HU-R.1a Panel de superadministrador: alta de bares, administradores y blanqueo de PIN
- **Plan:** Plataforma · **Prioridad:** Alta (en planificación, ver [`odd/tasks/platform-admin.md`](./odd/tasks/platform-admin.md))
- **Rol:** superadministrador (equipo de Tano).
- **Funcionalidad:** entrar a un panel propio, crear bares con su primer administrador, agregar administradores y blanquear el PIN de cualquier perfil.
- **Finalidad:** dar de alta y asistir a los clientes sin tocar la base de datos.
- **Criterios de aceptación:**
  1. Dado un superadministrador, cuando entra en `/platform/login` con su email y contraseña, entonces ve el listado de bares. Una sesión de negocio que llama a `/api/platform/*` recibe `401`.
  2. Dado el formulario de alta completo, cuando lo envía, entonces se crean juntos el negocio, sus 6 roles base, una caja y el perfil Administrador, y el bar puede iniciar sesión enseguida.
  3. Dado un email o un slug que ya existe, cuando envía el alta, entonces recibe un error que nombra el campo repetido y no se crea nada.
  4. Dado un bar, cuando el superadministrador agrega un administrador con nombre y PIN, entonces ese perfil aparece en el selector del bar con el rol Administrador.
  5. Dado un perfil bloqueado por intentos fallidos, cuando el superadministrador le blanquea el PIN, entonces el PIN nuevo entra al primer intento, el viejo ya no sirve y los dispositivos donde estaba en uso vuelven al selector.
- **Fuera de alcance:** suspender o cancelar bares, cambiar de plan desde el panel y blanquear la contraseña del negocio. Siguen en HU-R.1.

### Mejoras de la prueba manual (2026-12-13)
- **Detalle y criterios:** [`odd/tasks/mejoras-prueba-manual.md`](./odd/tasks/mejoras-prueba-manual.md) (S1 a S13).
- **Bugs:** Turnos no debe dar `429` en uso normal; volver atrás desde la carta de un bar no cierra la sesión del superadministrador.
- **Bar Estándar:** editar productos; confirmar antes de descartar un formulario con datos; categoría con búsqueda y filtro por categoría en el catálogo; editar y activar o desactivar cajas; notificaciones abajo y cerrables; Pedidos web en lista compacta con filtros (tipo y estado) e historial.
- **Superadministrador:** selector de plan con tarjetas (Estándar $50.000/mes y Premium $70.000/mes); botón para generar el PIN; tope de administradores (1 en Estándar y 3 en Premium) en la plataforma y dentro del bar.

## 10. Definición de terminado (DoD)

Una HU está terminada cuando:

1. Cumple todos sus criterios de aceptación.
2. Tiene tests de los casos de uso (dominio y aplicación) y pasa `tsc --noEmit` en los paquetes afectados.
3. La API valida permisos y plan en el servidor, no solo en la interfaz.
4. La interfaz sigue los tokens y componentes de [`design.md`](./design.md).
5. La documentación afectada (`product.md`, `architecture.md`) está actualizada.

## 11. Riesgos

| Riesgo | Probabilidad | Mitigación |
|---|---|---|
| Integración de Mercado Pago más lenta de lo previsto | Alta | Entorno de pruebas desde el día 4; regla de recorte al roadmap |
| Webhooks de Mercado Pago requieren URL pública en local | Alta | Túnel (ej. ngrok) para la demo o simulación del webhook |
| Una semana para una persona | Alta | Versiones reducidas de MVP4; demo guionada |
| Migrar `Drink` → `Product` rompe la web actual | Media | Migración con datos y verificación de tipos en los tres paquetes |
| Faltan pantallas de diseño para las funcionalidades nuevas | Alta | Ver brechas en `design.md`; reutilizar componentes existentes |
