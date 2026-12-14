# Tano para bares: manual de usuario

Guía de uso del sistema para el equipo del bar (dueños, encargados, cajeros, mozos, barra y cocina) y para quienes lo evalúan. Cada función explica **qué es**, **quién la usa**, **a qué plan pertenece** y los **pasos a seguir**. En las capturas, los círculos rojos numerados indican dónde hacer clic y coinciden con los pasos del texto.

> Los datos que se ven en las capturas son de demostración (los bares "La Esquina Cervecería", plan Estándar, y "Tano Bar Demo", plan Premium).

## Índice

1. [Qué es Tano](#1-qué-es-tano)
2. [Planes y costos](#2-planes-y-costos)
3. [Roles y permisos](#3-roles-y-permisos)
4. [Cómo se entra al sistema](#4-cómo-se-entra-al-sistema)
5. [El menú principal](#5-el-menú-principal)
6. [Cajas y turnos](#6-cajas-y-turnos)
7. [Caja: vender y cobrar](#7-caja-vender-y-cobrar)
8. [Catálogo de productos](#8-catálogo-de-productos)
9. [Historial de turnos](#9-historial-de-turnos)
10. [Reporte del día](#10-reporte-del-día)
11. [Equipo y roles](#11-equipo-y-roles)
12. [Configuración](#12-configuración)
13. [Carta QR y pedidos por WhatsApp](#13-carta-qr-y-pedidos-por-whatsapp)
14. [Pedidos web](#14-pedidos-web)
15. [Plan Premium: mesas, cuentas y comandas](#15-plan-premium-mesas-cuentas-y-comandas)
16. [Lo que el sistema todavía no hace](#16-lo-que-el-sistema-todavía-no-hace)

---

## 1. Qué es Tano

Tano es un sistema de punto de venta (POS) pensado para bares y restaurantes. Funciona desde el navegador, en una computadora, tablet o celular, sin instalar nada.

Permite:

- **Vender y cobrar** en el mostrador con efectivo, tarjeta, transferencia o QR.
- **Controlar la plata** de cada caja con turnos y arqueo ciego (el cajero cuenta el efectivo sin ver cuánto "debería" haber).
- **Administrar el catálogo** de productos y pausar los que se agotan.
- **Dar a cada persona un acceso propio** con PIN y permisos según su rol.
- **Recibir pedidos de clientes** desde una carta digital con código QR, que se envían por WhatsApp.
- **Ver cómo viene el negocio** con el reporte del día y el historial de turnos.
- **(Plan Premium)** Atender el salón: mesas, cuentas con nombre, dividir la cuenta y pantallas de comandas para barra y cocina.

## 2. Planes y costos

| | **Estándar** | **Premium** |
|---|---|---|
| **Costo** | **$50.000 por mes** | **$70.000 por mes** |
| Para quién | Bares que venden por mostrador y quieren orden en la caja | Bares con salón, mozos y cocina que atienden en mesa |
| Venta por mostrador con notas por ítem | Sí | Sí |
| Cobro en efectivo, tarjeta, transferencia y QR | Sí | Sí |
| Cobro con QR de Mercado Pago (monto exacto) | Sí | Sí |
| Cajas con turnos y arqueo ciego | Sí | Sí |
| Perfiles con PIN, roles y permisos editables | Sí | Sí |
| Catálogo de productos y categorías | Sí | Sí |
| Carta QR y pedidos por WhatsApp | Sí | Sí |
| Bandeja de pedidos web | Sí | Sí |
| Reporte del día e historial de turnos | Sí | Sí |
| Ticket imprimible | Sí | Sí |
| **Mesas y cuentas abiertas con nombre** | No | **Sí** |
| **Mover consumos entre mesas** | No | **Sí** |
| **Dividir la cuenta** | No | **Sí** |
| **Pantallas de comandas de barra y cocina** | No | **Sí** |
| Cajas simultáneas | Hasta 2 | Hasta 6 |
| Administradores | 1 | Hasta 3 |

**Qué incluyen los costos y qué no**

- El valor es **mensual y fijo** por bar. No hay otros cargos ni comisiones por venta de parte de Tano.
- No requiere comprar equipos: funciona en los dispositivos que el bar ya tiene.
- El ticket se imprime desde el navegador, con cualquier impresora o guardándolo como PDF.
- El plan y las fechas de la suscripción las administra el equipo de Tano (ver el manual de superadministración).

![En el plan Estándar, las funciones Premium aparecen con candado e invitan a pasar de plan](img/bar-candado-1-premium.png)

**Figura 2.1 – Pantalla que ve un bar Estándar al entrar a una función Premium.**

1. Botón **Escribinos para pasar a Premium**: abre el contacto con Tano para cambiar de plan.

## 3. Roles y permisos

Cada persona del bar tiene un **perfil** con un **rol**. El rol define qué opciones del menú ve y qué acciones puede hacer. Hay seis roles base y el bar puede ajustarlos o crear roles nuevos (ver [Equipo y roles](#11-equipo-y-roles)).

| Rol | Para quién | Qué puede hacer por defecto |
|---|---|---|
| **Administrador** | Dueño o responsable | Todo, incluido gestionar usuarios, roles, cajas y configuración. No se puede quitar ni limitar. |
| **Encargado** | Quien supervisa el turno | Vender, anular, descuentos, abrir y cerrar caja viendo el esperado, registrar ingresos y egresos, editar el catálogo, decidir pedidos web, ver reportes. En Premium: mesas, cuentas y comandas. |
| **Cajero** | Quien cobra en el mostrador | Vender, anular y reimprimir tickets, abrir y cerrar caja con arqueo ciego (ve lo cobrado por transferencia, tarjeta y QR, pero no el efectivo esperado), ver el catálogo y decidir pedidos web. |
| **Mozo** *(Premium)* | Atiende el salón | Abrir mesas, mover consumos, dividir cuentas, ver el catálogo y marcar ítems como entregados. |
| **Barra** *(Premium)* | Prepara bebidas | Ver la pantalla de comandas de barra y marcar ítems listos. |
| **Cocina** *(Premium)* | Prepara comidas | Ver la pantalla de comandas de cocina y marcar ítems listos. |

**Cantidad de administradores:** el plan Estándar incluye 1 y el Premium hasta 3. Para sumar más, hay que pedirlo al equipo de Tano.

## 4. Cómo se entra al sistema

El ingreso tiene dos pasos: primero se conecta **el local** (una sola vez por dispositivo) y después cada persona entra con **su perfil y su PIN**.

![Pantalla de ingreso del local](img/bar-ingreso-1-local.png)

**Figura 4.1 – Conectar el local.**

1. Escribí el **correo del local**, el que te dio Tano.
2. Escribí la **contraseña** del local.
3. Hacé clic en **Conectar Local**.

![Selección de perfil e ingreso del PIN](img/bar-ingreso-2-perfil-pin.png)

**Figura 4.2 – Elegir el perfil y escribir el PIN.**

1. Elegí **tu perfil** (nombre y rol).
2. Escribí tu **PIN** (de 4 a 6 números) con el teclado o tocando los números en pantalla.
3. Hacé clic en **Iniciar Turno** para entrar. *(El botón se llama así, pero solo inicia tu sesión; el turno de caja se abre aparte.)*
4. Si estás en un dispositivo que no es del local, usá **Cambiar local** para conectar otro.

**Seguridad:** después de 5 PIN incorrectos el perfil se bloquea unos minutos. Si olvidaste tu PIN, pedile al Administrador que te asigne uno nuevo (ver [Editar usuario y PIN](#editar-un-usuario-o-cambiar-su-pin)).

## 5. El menú principal

Tocá el botón de menú (arriba a la izquierda) para abrirlo. **Cada persona ve solo las opciones que su rol permite.** La captura muestra el menú de un Administrador del plan Estándar.

![Menú principal del Administrador](img/bar-menu-1-administrador.png)

**Figura 5.1 – Menú principal.**

| N.º | Opción | Para qué sirve |
|---|---|---|
| 1 | **Caja** | Pantalla de venta del turno abierto |
| 2 | **Pedidos web** | Bandeja de pedidos que llegan de la carta QR (el número indica los pendientes) |
| 3 | **Cajas** | Ver, crear y editar cajas; abrir y cerrar turnos |
| 4 | **Turnos** | Historial de turnos cerrados |
| 5 | **Productos** | Catálogo |
| 6 | **Reportes** | Reporte del día |
| 7 | **Equipo y Roles** | Usuarios, roles y permisos |
| 8 | **Configuración** | Carta pública, QR y Mercado Pago |
| 9 | **Mesas** *(Premium)* | Salón y cuentas abiertas |
| 10 | **Barra** *(Premium)* | Comandas de barra |
| 11 | **Cocina** *(Premium)* | Comandas de cocina |
| 12 | **Cerrar sesión** | Sale de tu perfil (el local sigue conectado) |

En el plan Estándar, las opciones Premium aparecen con un candado.

---

## 6. Cajas y turnos

**Qué es.** Una **caja** es un puesto de cobro (por ejemplo "Caja Principal" o "Barra Patio"). Para vender hay que tener un **turno abierto** en una caja: el turno registra el efectivo inicial, todas las ventas, los movimientos de efectivo y el cierre con arqueo.
**Quién la usa.** Administrador y Encargado gestionan las cajas; Cajero abre y cierra turnos según su permiso.
**Plan.** Estándar y Premium (hasta 2 y hasta 6 cajas, respectivamente).

### Ver las cajas

![Lista de cajas](img/bar-cajas-1-lista.png)

**Figura 6.1 – Lista de cajas.**

1. **Nueva Caja**: crea una caja.
2. Filtros **Todas**, **Turno Abierto** y **Disponibles** para ver las cajas según su estado.
3. Lápiz: edita el nombre o activa/desactiva esa caja.
4. **Abrir Turno**: abre el turno de una caja disponible. En una caja con turno abierto aparecen **Entrar a Caja**, **Movimiento** y **Cerrar**.

### Crear una caja

![Diálogo Nueva Caja](img/bar-cajas-2-nueva.png)

**Figura 6.2 – Nueva caja.**

1. Escribí el **nombre** de la caja (hasta 80 caracteres). El aviso azul indica cuántas cajas permite tu plan.
2. Dejá activo el interruptor **Estado activo** para poder abrir turnos en ella.
3. Hacé clic en **Crear Caja**.

### Editar o desactivar una caja

![Diálogo Editar Caja](img/bar-cajas-3-editar.png)

**Figura 6.3 – Editar caja.**

1. Cambiá el **nombre** si hace falta.
2. Apagá **Estado activo** para desactivar la caja (no se puede desactivar una caja con turno abierto). El historial se conserva.
3. Hacé clic en **Guardar Cambios**.

### Abrir un turno

![Diálogo Abrir Turno](img/bar-cajas-4-abrir-turno.png)

**Figura 6.4 – Abrir turno.**

1. Escribí el **efectivo inicial** que hay en la caja (el "cambio" con el que arrancás).
2. Si querés, indicá la hora en que termina tu jornada en **Mi jornada termina a las**. Es opcional y es solo un recordatorio: no cierra la caja (ver [Aviso de fin de jornada](#aviso-de-fin-de-jornada)). La hora es la de Buenos Aires; si ya pasó, se toma la de mañana.
3. Hacé clic en **Abrir Caja e Ingresar**. Vas a pasar directo a la pantalla de venta.

### Tarjeta de una caja con turno abierto

![Tarjeta de caja con turno abierto](img/bar-turno-1-tarjeta.png)

**Figura 6.5 – Caja con turno abierto.**

1. **Entrar a Caja**: vuelve a la pantalla de venta de ese turno.
2. **Movimiento**: registra un ingreso o egreso de efectivo.
3. **Cerrar**: cierra el turno con arqueo.

Si el turno tiene hora de fin, la tarjeta la muestra: **Termina a las HH:MM**, o **Jornada vencida** en rojo cuando ya pasó (ver [Aviso de fin de jornada](#aviso-de-fin-de-jornada)).

### Registrar un ingreso o egreso de efectivo

Sirve para dejar asentada plata que entra o sale de la caja sin ser una venta (por ejemplo, compra de hielo o un refuerzo de cambio).

![Diálogo Movimiento de caja](img/bar-turno-2-movimiento.png)

**Figura 6.6 – Movimiento de caja.**

1. Elegí el **tipo**: **Ingreso (+)** o **Egreso (−)**.
2. Escribí el **monto**.
3. Escribí el **motivo** (obligatorio).
4. Hacé clic en **Registrar**.

### Cerrar el turno

Al cerrar, el cajero cuenta el efectivo y declara cuánto hay. El sistema lo compara con lo esperado y muestra la diferencia.

No se puede cerrar un turno que tiene pedidos abiertos o pendientes: primero hay que cobrarlos, anularlos o rechazarlos.

**Cierre ciego (Cajero).** El cajero ve lo que se cobró por medios digitales, para saber qué debería figurar en transferencias, tarjeta y QR, pero **no ve** el efectivo vendido ni cuánto efectivo debería haber, para que cuente de verdad.

![Cierre de caja ciego](img/bar-turno-5-cierre-ciego.png)

**Figura 6.7 – Cierre ciego (rol Cajero).**

1. **Cobrado en el turno por medios digitales**: lo cobrado por Transferencia, Tarjeta, QR y QR Mercado Pago. El efectivo no aparece.
2. Contá el efectivo y escribilo en **Efectivo contado**.
3. Agregá **notas** si hay algo para aclarar (opcional).
4. Hacé clic en **Confirmar Cierre**.

**Cierre con esperado (Administrador y Encargado).** Quienes tienen el permiso "Ver monto esperado" ven el resumen completo antes de declarar.

![Cierre de caja con efectivo esperado](img/bar-turno-3-cierre.png)

**Figura 6.8 – Cierre viendo el esperado.**

1. **Resumen del efectivo**: caja inicial, ventas en efectivo, ingresos y egresos, y el **efectivo esperado**.
2. **Ventas del turno por medio de pago**: efectivo, transferencia, tarjeta, QR y QR Mercado Pago. Solo el efectivo entra en el efectivo esperado; el resto es informativo.
3. Escribí el **efectivo contado**.
4. Agregá **notas** (opcional).
5. Hacé clic en **Confirmar Cierre**.

> **Para que el cajero vea todo.** Si el bar prefiere que el Cajero cierre con el esperado a la vista, se le activa el permiso **Ver monto esperado (arqueo no ciego)** en [Equipo y roles](#11-equipo-y-roles).

![Resultado del cierre](img/bar-turno-4-resultado.png)

**Figura 6.9 – Resultado del cierre.** Muestra lo esperado, lo declarado y la **diferencia** (faltante, sobrante o exacto). Lo ve cualquier rol, también el Cajero, una vez cerrado el turno.

1. **Listo**: cierra el aviso. El turno queda guardado en el [historial](#9-historial-de-turnos).

### Aviso de fin de jornada

Si al abrir el turno indicaste a qué hora termina tu jornada, el sistema te lo recuerda para que el turno no quede abierto de más. **Es solo informativo: nunca cierra la caja ni bloquea la venta.**

![Aviso de fin de jornada próximo](img/bar-turno-6-aviso-jornada.png)

**Figura 6.10 – Aviso 15 minutos antes de la hora de fin.** Aparece en todas las pantallas de la caja, debajo del encabezado.

1. El mensaje indica la hora y cuántos minutos faltan.
2. **Ir a cajas**: lleva a la lista de cajas para cerrar el turno.

![Aviso de jornada vencida](img/bar-turno-8-aviso-vencido.png)

**Figura 6.11 – Aviso cuando la hora ya pasó.** Se vuelve rojo y queda fijo hasta que se cierra el turno.

1. El mensaje avisa que la jornada terminó y pide cerrar la caja.

![Caja con la jornada vencida](img/bar-turno-7-jornada-vencida.png)

**Figura 6.12 – Caja con la jornada vencida en la lista de cajas.** Sirve para que el encargado detecte turnos que quedaron abiertos.

1. **Jornada vencida**: indica a qué hora debía terminar el turno.
2. **Cerrar**: cierra el turno.

---

## 7. Caja: vender y cobrar

**Qué es.** La pantalla de venta en el mostrador: se arma el pedido, se agregan notas y se cobra.
**Quién la usa.** Cajero, Encargado, Administrador.
**Plan.** Estándar y Premium.
**Requisito.** Tener un turno abierto (ver [Cajas y turnos](#6-cajas-y-turnos)).

### Armar la venta

![Pantalla de venta](img/bar-caja-1-venta.png)

**Figura 7.1 – Pantalla de venta.**

La pantalla ocupa todo el alto del dispositivo: la lista de productos y el pedido en curso se desplazan por separado, así el botón **Cobrar** siempre queda a la vista.

1. **Buscá** el producto escribiendo parte del nombre.
2. Tocá el **producto** para sumarlo al pedido.
3. Usá **+** y **−** para ajustar la cantidad.
4. Agregá una **nota** al ítem si hace falta (por ejemplo, "sin hielo").
5. Tocá **Cobrar** para pasar al pago.

### Cobrar en efectivo

![Cobro en efectivo con vuelto](img/bar-caja-2-cobro-efectivo.png)

**Figura 7.2 – Cobro en efectivo.**

1. Elegí **Efectivo**.
2. Escribí cuánto te entrega el cliente o tocá un monto rápido (**Exacto**, $10.000, $20.000, $50.000).
3. Revisá el **Vuelto a entregar**.
4. Tocá **Confirmar Cobro**.

### Otros medios de pago

![Medios de pago](img/bar-caja-4-medios.png)

**Figura 7.3 – Medios de pago.**

1. **Efectivo**.
2. **Transf.** (transferencia).
3. **Tarjeta**.
4. **Pago QR**. Si el bar vinculó Mercado Pago ([Configuración](#12-configuración)), el QR se genera por el **monto exacto** y el pago se confirma solo cuando el cliente paga.
5. **Confirmar Cobro**.

### Ticket

Al terminar el cobro se muestra el ticket de la venta.

![Ticket de venta](img/bar-caja-3-ticket.png)

**Figura 7.4 – Ticket.**

1. **Imprimir Ticket**: abre la impresión del navegador (cualquier impresora o "Guardar como PDF").
2. **Nueva Venta**: vuelve a la pantalla de venta.

### Ver, reimprimir y anular ventas

Desde la pantalla de venta, el ícono del reloj (historial) abre las ventas del turno.

![Ventas del turno](img/bar-caja-5-ventas.png)

**Figura 7.5 – Ventas del turno.**

1. **Reimprimir**: vuelve a imprimir el ticket.
2. **Anular**: cancela la venta.

![Anular venta](img/bar-caja-6-anular.png)

**Figura 7.6 – Anular una venta.**

1. Escribí el **motivo**.
2. Hacé clic en **Confirmar Anulación**. Si tu perfil no tiene permiso para anular, el sistema pide el **PIN de un supervisor** que autorice.

### En el celular

La pantalla de venta se adapta al celular: el catálogo se muestra en tarjetas y el botón **Cobrar** queda fijo abajo.

![Caja en celular](img/bar-movil-1-caja.png)

**Figura 7.7 – Caja en celular.**

1. **Buscador** de productos.
2. **Producto**: tocalo para sumarlo.
3. **Cambiar Caja**: vuelve a la lista de cajas.

![Cobro en celular](img/bar-movil-2-cobrar.png)

**Figura 7.8 – Botón Cobrar en celular.**

1. **Cobrar**: muestra la cantidad de ítems y el total; al tocarlo se abre el pago con los mismos medios que en la computadora.

---

## 8. Catálogo de productos

**Qué es.** La lista de lo que vende el bar, organizada en categorías, con precio, descripción y estación de preparación.
**Quién la usa.** Administrador y Encargado (crear y editar); otros roles solo lo ven. El permiso "Cambiar disponibilidad" permite pausar productos sin editarlos.
**Plan.** Estándar y Premium.

![Catálogo de productos](img/bar-productos-1-lista.png)

**Figura 8.1 – Catálogo.**

1. **Nueva Categoría**.
2. **Nuevo Producto**.
3. Pestañas de **categorías** para filtrar la lista.
4. Filtro por estado: **Todos**, **Disponibles** o **Pausados**.
5. **Buscador** de productos.
6. Lápiz: edita el producto. El interruptor de cada tarjeta lo **pausa o reactiva**.

### Crear una categoría

![Nueva categoría](img/bar-productos-2-categoria.png)

**Figura 8.2 – Nueva categoría.**

1. Escribí el **nombre** (por ejemplo, "Postres").
2. Hacé clic en **Guardar Categoría**.

### Crear un producto

![Nuevo producto](img/bar-productos-4-nuevo.png)

**Figura 8.3 – Nuevo producto.**

1. Escribí el **nombre**.
2. Escribí el **precio**.
3. Elegí la **categoría**.
4. Elegí **dónde se prepara**: **Barra** o **Cocina**. En el plan Premium, esto define a qué pantalla de comandas llega el ítem.
5. Agregá una **descripción** (opcional).
6. Dejá activo **Disponible para venta** para que aparezca en la caja.
7. Hacé clic en **Guardar Producto**.

![Elegir categoría con buscador](img/bar-productos-3-categoria-busqueda.png)

**Figura 8.4 – El selector de categoría tiene buscador.** La lista se despliega flotando sobre el formulario, así no hace falta desplazarse aunque haya muchas categorías.

1. Escribí parte del nombre de la categoría.
2. Elegí la categoría de la lista.

### Editar un producto

![Editar producto](img/bar-productos-5-editar.png)

**Figura 8.5 – Editar producto.** Los cambios de precio **no alteran las ventas ya registradas**.

1. Cambiá los datos que necesites (por ejemplo, el **precio**).
2. Hacé clic en **Guardar Cambios**.

### Pausar un producto agotado

![Pausar productos](img/bar-productos-6-pausar.png)

**Figura 8.6 – Pausar y encontrar productos pausados.**

1. Apagá el **interruptor** del producto: deja de aparecer en la caja y en la carta pública, pero no se borra.
2. Usá el filtro **Pausados** para verlos.
3. Usá el **buscador** para encontrar uno puntual.

---

## 9. Historial de turnos

**Qué es.** La lista de turnos cerrados, con lo esperado, lo declarado y la diferencia de cada uno.
**Quién la usa.** Administrador y Encargado.
**Plan.** Estándar y Premium.

![Historial de turnos](img/bar-turnos-1-historial.png)

**Figura 9.1 – Historial de turnos.**

1. **Desde**: fecha de inicio del filtro.
2. **Hasta**: fecha de fin.
3. **Caja**: mostrar una caja puntual o todas.
4. Tocá un turno para ver su detalle. La columna **Diferencia** indica *Exacto* o *Faltante/Sobrante* con el monto.

![Detalle de un turno](img/bar-turnos-2-detalle.png)

**Figura 9.2 – Detalle del turno.**

1. **Arqueo**: apertura, ventas en efectivo, ingresos, egresos, esperado y declarado.
2. **Diferencia** del cierre y las notas del cajero.
3. **Ventas por medio de pago** del turno.
4. **Movimientos de caja** registrados.

## 10. Reporte del día

**Qué es.** Un resumen de las ventas de una jornada. La jornada comprende **de 06:00 a 06:00** (una venta de la madrugada pertenece al día anterior).
**Quién la usa.** Quien tenga el permiso "Ver reporte del día" (Administrador, Encargado).
**Plan.** Estándar y Premium.

![Reporte del día](img/bar-reportes-1-dia.png)

**Figura 10.1 – Reporte del día.**

1. **Fecha**: elegí la jornada a consultar.
2. **Total vendido**, **cantidad de ventas** y **ticket promedio**.
3. **Ventas por medio de pago**: efectivo, transferencia, tarjeta y QR.
4. **Top 10** de los productos más vendidos, con unidades y facturación.

---

## 11. Equipo y roles

**Qué es.** Donde se crean las personas que usan el sistema (con su PIN) y se define qué puede hacer cada rol.
**Quién la usa.** Administrador (permisos "Gestionar usuarios" y "Gestionar roles").
**Plan.** Estándar y Premium.

### Roles y permisos

![Roles y permisos](img/bar-equipo-1-roles.png)

**Figura 11.1 – Roles y permisos.**

1. **Nuevo Rol**: crea un rol propio.
2. Elegí un **rol** de la lista para ver y editar sus permisos.
3. Marcá o desmarcá los **permisos** (agrupados en Ventas, Caja, Mesas, Comandas, Catálogo, Pedidos web, Reportes, Gastos y Configuración). Los grupos marcados *Premium* aplican solo a ese plan.
4. **Guardar permisos**.

El rol **Administrador** tiene acceso total y no se puede modificar.

![Nuevo rol](img/bar-equipo-2-nuevo-rol.png)

**Figura 11.2 – Nuevo rol.**

1. Escribí el **nombre** del rol (por ejemplo, "Bartender senior").
2. Hacé clic en **Crear Rol** y después marcá sus permisos como en la figura 11.1.

### Usuarios

![Lista de usuarios](img/bar-equipo-3-usuarios.png)

**Figura 11.3 – Usuarios.**

1. **Nuevo Usuario**.
2. Interruptor **Estado**: activa o desactiva a la persona (una persona desactivada no puede entrar).
3. **Editar / PIN**: cambia nombre, rol o PIN.

### Crear un usuario

![Nuevo usuario](img/bar-equipo-4-nuevo-usuario.png)

**Figura 11.4 – Nuevo usuario operativo.**

1. Escribí el **nombre**.
2. Elegí el **rol**.
3. Definí un **PIN** de 4 a 6 números y comunicáselo a la persona.
4. El aviso recuerda cuántos Administradores permite el plan (Estándar: 1; Premium: hasta 3). Para sumar más, contactá a Tano.
5. Hacé clic en **Crear Usuario**.

### Editar un usuario o cambiar su PIN

![Editar usuario](img/bar-equipo-5-editar-usuario.png)

**Figura 11.5 – Editar usuario.**

1. Cambiá el **nombre**.
2. Cambiá el **rol**.
3. Escribí un **nuevo PIN** solo si querés cambiarlo (si lo dejás vacío, no cambia).
4. Hacé clic en **Guardar**.

---

## 12. Configuración

**Qué es.** Ajustes del negocio: la dirección de la carta pública, el WhatsApp que recibe los pedidos, el código QR y la conexión con Mercado Pago.
**Quién la usa.** Administrador.
**Plan.** Estándar y Premium.

### Carta pública y código QR

![Configuración de la carta y el QR](img/bar-config-1-carta.png)

**Figura 12.1 – Carta pública y código QR.**

1. **Dirección de la carta**: el nombre que forma el enlace público (solo minúsculas, números y guiones; entre 3 y 60 caracteres).
2. **WhatsApp para pedidos**: el número, solo dígitos y con código de país, sin "+" (por ejemplo, 5493815551234).
3. **Guardar cambios**.
4. **Enlace** de la carta: tocalo para abrirla tal como la ve el cliente.
5. **Descargar QR**: baja el código QR para imprimirlo y pegarlo en las mesas o la barra.

### Mercado Pago

Permite cobrar con un QR por el monto exacto de cada venta, con confirmación automática del pago.

![Configuración de Mercado Pago](img/bar-config-2-mercadopago.png)

**Figura 12.2 – Vincular Mercado Pago.**

1. **Access token**: lo obtenés en tu cuenta de Mercado Pago (Tus integraciones › Credenciales de producción). Se guarda cifrado y no se vuelve a mostrar.
2. **Clave secreta del webhook** (opcional).
3. **Ciudad, provincia y ubicación** del local.
4. **Vincular Mercado Pago**.

> Las condiciones y costos propios de Mercado Pago dependen de tu cuenta con ellos. Tano no cobra comisión por los cobros.

---

## 13. Carta QR y pedidos por WhatsApp

**Qué es.** Una carta digital pública a la que se entra escaneando el QR (o con el enlace). El cliente arma su pedido, lo confirma y se abre WhatsApp con el pedido listo para enviar al bar. Además, el pedido queda registrado en [Pedidos web](#14-pedidos-web).
**Quién la usa.** El cliente final, sin instalar nada ni crear cuenta.
**Plan.** Estándar y Premium.

![Carta del bar en el celular](img/bar-carta-1-menu.png)

**Figura 13.1 – La carta.**

1. El cliente ve los **productos** por categoría con su precio. Los productos pausados no aparecen.
2. **Agregar** suma el producto al pedido (cada toque suma una unidad).

![Botón Ver pedido](img/bar-carta-2-ver-pedido.png)

**Figura 13.2 – Ver el pedido.**

1. **Ver pedido**: muestra la cantidad de ítems y el total. Tocalo para revisar y enviar.

![Datos del cliente y confirmación](img/bar-carta-3-datos.png)

**Figura 13.3 – Confirmar el pedido.**

1. **+ / −**: ajusta la cantidad de cada producto.
2. **Nota** del ítem (por ejemplo, "sin hielo").
3. **Nombre** del cliente.
4. **Teléfono** del cliente.
5. Tipo de pedido: **Retiro** o **Delivery** (si es delivery, se pide la dirección).
6. **Confirmar y enviar por WhatsApp**: se abre WhatsApp con el pedido y su número para que el cliente lo envíe al bar.

---

## 14. Pedidos web

**Qué es.** La bandeja donde llegan los pedidos hechos desde la carta QR. El bar los acepta o rechaza y, una vez aceptados, los cobra como cualquier venta.
**Quién la usa.** Cajero, Encargado, Administrador (permisos "Ver pedidos entrantes" y "Aceptar o rechazar pedido").
**Plan.** Estándar y Premium.

![Bandeja de pedidos web](img/bar-pedidos-1-lista.png)

**Figura 14.1 – Pedidos activos.**

1. **Activos**: pedidos pendientes y aceptados por cobrar.
2. Filtro por tipo: **Todos**, **Retiro** o **Delivery**.
3. Filtro por estado: **Todos**, **Pendientes** o **Aceptados**.
4. **WhatsApp**: abre un chat con el cliente con el mensaje ya escrito (ver [Hablar con el cliente](#hablar-con-el-cliente-por-whatsapp)).
5. **Modificar**: cambia los productos del pedido (ver [Modificar un pedido](#modificar-un-pedido)).
6. **Rechazar** un pedido pendiente.
7. **Aceptar** un pedido pendiente.
8. **Cobrar** un pedido ya aceptado.

Al tocar un pedido se despliega su detalle: teléfono, ítems con sus notas y el total.

![Detalle de un pedido](img/bar-pedidos-2-detalle.png)

**Figura 14.2 – Detalle de un pedido.**

1. Tocá el pedido para ver los datos del cliente y cada ítem con su nota.

### Aceptar un pedido

![Aceptar pedido](img/bar-pedidos-3-aceptar.png)

**Figura 14.3 – Aceptar pedido.**

1. Elegí la **caja** (con turno abierto) donde se registra el pedido.
2. Hacé clic en **Aceptar pedido**.

### Rechazar un pedido

![Rechazar pedido](img/bar-pedidos-4-rechazar.png)

**Figura 14.4 – Rechazar pedido.**

1. Escribí el **motivo** (opcional), por ejemplo "Sin stock de papas".
2. Hacé clic en **Rechazar pedido**.

### Cobrar un pedido aceptado

![Cobrar pedido web](img/bar-pedidos-5-cobrar.png)

**Figura 14.5 – Cobrar pedido.**

1. Elegí el **medio de pago** (Efectivo, Transferencia, Tarjeta o QR).
2. Si es efectivo, escribí el **efectivo recibido**.
3. Hacé clic en **Confirmar cobro**.

### Historial

![Historial de pedidos web](img/bar-pedidos-6-historial.png)

**Figura 14.6 – Historial.**

1. **Historial**: todos los pedidos con su estado (*Pendiente*, *Aceptado*, *Cobrado*, *Rechazado*, *Anulado*), con filtros por tipo, estado y fechas.

### Modificar un pedido

Sirve para ajustar un pedido pendiente o aceptado antes de cobrarlo, por ejemplo cuando un producto se quedó sin stock. Requiere el permiso "Aceptar o rechazar pedido".

![Modificar un pedido](img/bar-pedidos-7-modificar.png)

**Figura 14.7 – Modificar pedido.**

1. **−** y **+**: bajan o suben la cantidad de ese producto. Con cantidad cero el producto queda quitado del pedido.
2. **⇄**: cambia ese producto por otro y conserva la cantidad.
3. **Papelera**: elimina el producto del pedido. El producto queda tachado y el botón pasa a ser un **+** que lo restaura.
4. **Nota**: agrega o corrige la nota del producto (por ejemplo, "bien frías").
5. **Agregar producto**: suma otro producto al pedido.
6. **Guardar cambios**: se habilita cuando hay algo para guardar y el pedido conserva al menos un producto. El total se recalcula y aparece el aviso "Pedido #N actualizado".

Los productos agregados se cobran al **precio actual** de la carta, y el **Nuevo total** del diálogo muestra cómo queda el pedido. No se puede modificar un pedido que ya no está activo ni uno con un pago de Mercado Pago en curso.

![Agregar un producto al pedido](img/bar-pedidos-8-agregar.png)

**Figura 14.8 – Agregar o cambiar un producto.** La lista se despliega por encima del formulario y se puede buscar.

1. Escribí parte del nombre del producto.
2. Elegí el producto de la lista.

> El sistema no le avisa al cliente que su pedido cambió. Conviene comunicárselo por WhatsApp.

### Hablar con el cliente por WhatsApp

El botón **WhatsApp** de cada pedido abre un chat con el teléfono que dejó el cliente, con el mensaje ya escrito:

- Delivery: *"Hola, me comunico por el pedido #618 que contiene 2 x Jarra 1 L, hacia la dirección Belgrano 500."*
- Retiro: *"Hola, me comunico por el pedido #618 que contiene 2 x Jarra 1 L, para retirar en el local."*

El botón no aparece si el pedido no tiene un teléfono utilizable. El mensaje se puede editar antes de enviarlo.

### Aviso de pedido nuevo

Cuando entra un pedido mientras trabajás en el sistema, aparece un aviso en el centro de la pantalla. **No interrumpe lo que estás haciendo**: no tapa la pantalla ni te saca del formulario o la venta en curso.

![Aviso de pedido nuevo](img/bar-pedidos-9-alerta.png)

**Figura 14.9 – Aviso de pedido nuevo.**

1. **Seguir**: cierra el aviso y seguís con tu tarea. El pedido queda en la bandeja.
2. **Ver pedido**: lleva a la bandeja de Pedidos web.

El aviso se actualiza solo: el sistema consulta los pedidos nuevos cada 10 segundos, sin recargar la página.

---

## 15. Plan Premium: mesas, cuentas y comandas

Las funciones de este capítulo son **exclusivas del plan Premium**. En un bar Estándar aparecen con candado (ver figura 2.1).

El flujo del salón es:

1. El **mozo** abre una mesa y carga los consumos.
2. Cada ítem llega a la pantalla de **Barra** o **Cocina**, según cómo se configuró el producto.
3. Barra o cocina lo marca **Listo**.
4. El mozo lo lleva y lo marca **Entregado**.
5. Al final se **cobra** la mesa (entera o dividida).

### Mesas y cuentas

**Qué es.** El plano del salón con todas las mesas (libres u ocupadas) y las **cuentas abiertas** sin mesa (por ejemplo, un cumpleaños).
**Quién la usa.** Mozo, Encargado, Administrador.

![Plano de mesas](img/prem-mesas-1-plano.png)

**Figura 15.1 – Plano de mesas.**

1. Mesa **libre** (borde punteado): tocala para abrir una cuenta.
2. Mesa **ocupada**: muestra el total, la cantidad de ítems y el tiempo abierta.
3. **Nueva cuenta**: abre una cuenta sin mesa.
4. **Cuentas abiertas**: las cuentas con nombre se listan abajo.

### Cargar consumos

![Cuenta de una mesa](img/prem-mesas-2-cuenta.png)

**Figura 15.2 – Cuenta de una mesa.**

1. **Buscá** un producto.
2. Filtrá por **categoría**.
3. Tocá el **producto** para sumarlo a la cuenta.
4. **Entregado**: marca el ítem como entregado cuando ya salió de la barra o cocina (aparece cuando está *Listo para llevar*).
5. **Mover ítems**: pasa consumos a otra mesa o cuenta.
6. **Dividir cuenta**: reparte el total en partes.
7. **Cobrar**: cobra la cuenta.
8. **Anular cuenta**: cancela la cuenta completa.

### Abrir una cuenta con nombre

![Nueva cuenta](img/prem-mesas-6-nueva-cuenta.png)

**Figura 15.3 – Nueva cuenta.**

1. Escribí el **nombre** que la identifica (por ejemplo, "Barra - Juan").
2. Hacé clic en **Abrir cuenta**.

### Mover consumos entre mesas

Útil cuando los clientes cambian de mesa o se juntan.

![Mover ítems](img/prem-mesas-3-mover.png)

**Figura 15.4 – Mover ítems.**

1. Con **+** elegí cuántas unidades de cada producto mover.
2. Elegí la **mesa o cuenta** de destino. Si la mesa está libre, se abre con los ítems movidos.
3. Hacé clic en **Mover ítems**.

### Dividir la cuenta

![Dividir cuenta](img/prem-mesas-4-dividir.png)

**Figura 15.5 – Dividir cuenta.**

1. Elegí la **cantidad de partes iguales** (de 2 a 20). El sistema muestra el monto de cada una.
2. Hacé clic en **Dividir en partes**. Cada parte se cobra por separado, con su propio medio de pago.

### Cobrar la mesa

![Cobrar una mesa](img/prem-mesas-5-cobrar.png)

**Figura 15.6 – Cobrar mesa.**

1. Confirmá la **caja** (con turno abierto) donde se registra el cobro.
2. Elegí el medio: **Efectivo**, **Transferencia**, **Tarjeta**, **Pago QR** o **QR Mercado Pago**.
3. Si es efectivo, escribí el efectivo recibido.
4. Hacé clic en **Confirmar cobro**.

### Anular una cuenta

![Anular cuenta](img/prem-mesas-7-anular.png)

**Figura 15.7 – Anular cuenta.** La cuenta se cancela con todos sus consumos y la mesa queda libre. **No se puede deshacer.**

1. Escribí el **motivo** (opcional).
2. Hacé clic en **Confirmar anulación**.

### Comandas de barra y cocina

**Qué es.** Dos pantallas (una para la barra y otra para la cocina) que muestran en tiempo real lo que hay que preparar. Se actualizan solas cada 5 segundos. Cada ítem va a la pantalla de la estación que se eligió al crear el producto. Las comandas demoradas se resaltan en rojo.
**Quién la usa.** Barra y Cocina (marcan listo); Mozo, Encargado y Administrador pueden verlas.

![Comandas de barra](img/prem-kds-1-barra.png)

**Figura 15.8 – Comandas de barra.**

1. Cada tarjeta es una **mesa o cuenta** con el tiempo transcurrido.
2. **Listo**: marca ese ítem como preparado.
3. **Todo listo**: marca todos los ítems de la tarjeta.

![Comandas de cocina](img/prem-kds-2-cocina.png)

**Figura 15.9 – Comandas de cocina.**

1. Misma mecánica que en barra, con los ítems de cocina.
2. **Listo** marca el ítem como preparado. Abajo se ven los **Listos recientemente**.

### Entregar al cliente

![Marcar ítem entregado](img/prem-kds-3-entregar.png)

**Figura 15.10 – Entregar.**

1. El ítem pasa a **Listo para llevar**: el mozo lo ve en la cuenta.
2. Al servirlo, tocá **Entregado**.

---

## 16. Lo que el sistema todavía no hace

Para que no haya sorpresas en una demo o en la evaluación:

- **Facturación electrónica (ARCA)**: no está incluida.
- **Descuentos**: el permiso existe, pero la venta todavía no permite aplicarlos.
- **Stock**: no se controla inventario ni se avisa de faltantes (sí se puede pausar un producto a mano).
- **Gastos**: los permisos existen, pero todavía no hay pantalla de gastos.
- **Reportes avanzados y exportación a Excel**: hoy solo existe el reporte del día.
- **WhatsApp**: el pedido se envía con un enlace de WhatsApp; no hay respuestas automáticas ni integración con WhatsApp Business.
