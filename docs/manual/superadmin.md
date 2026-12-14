# Tano: manual del superadministrador

Guía para el equipo de Tano que da de alta y administra los bares clientes. Explica **qué es** cada función, **qué hace** y los **pasos** a seguir. Los círculos rojos numerados de las capturas coinciden con los pasos del texto.

> Los datos de las capturas son de demostración.

## Índice

1. [Qué es el superadministrador](#1-qué-es-el-superadministrador)
2. [Los planes y sus costos](#2-los-planes-y-sus-costos)
3. [Cómo se entra al panel](#3-cómo-se-entra-al-panel)
4. [Lista de bares](#4-lista-de-bares)
5. [Dar de alta un bar](#5-dar-de-alta-un-bar)
6. [Detalle de un bar](#6-detalle-de-un-bar)
7. [Suscripción: plan, estado y fechas](#7-suscripción-plan-estado-y-fechas)
8. [Dar de baja y reactivar un bar](#8-dar-de-baja-y-reactivar-un-bar)
9. [Editar los datos del bar](#9-editar-los-datos-del-bar)
10. [Administrar las personas del bar](#10-administrar-las-personas-del-bar)
11. [Lo que el panel todavía no hace](#11-lo-que-el-panel-todavía-no-hace)

---

## 1. Qué es el superadministrador

Es el acceso del **equipo de Tano**, separado del sistema de los bares. Desde ahí se gestiona todo el ciclo de un cliente:

- **Alta** de un bar nuevo en un solo paso.
- **Plan y suscripción**: elegir o cambiar el plan, el estado y las fechas.
- **Baja y reactivación** de un bar.
- **Datos del bar**: nombre, WhatsApp, cantidad de cajas y notas internas.
- **Personas**: agregar administradores, cambiar roles, activar o desactivar perfiles y blanquear PINs.

El superadministrador **no ve ni opera** las ventas, cajas o productos de ningún bar: solo administra las cuentas.

## 2. Los planes y sus costos

| | **Estándar** | **Premium** |
|---|---|---|
| **Costo** | **$50.000 por mes** | **$70.000 por mes** |
| Para quién | Bares que venden por mostrador y quieren orden en la caja | Bares con salón, mozos y cocina que atienden en mesa |
| Venta por mostrador, cobros en efectivo, tarjeta, transferencia y QR | Sí | Sí |
| QR de Mercado Pago por el monto exacto | Sí | Sí |
| Cajas con turnos y arqueo ciego | Sí | Sí |
| Perfiles con PIN, roles y permisos | Sí | Sí |
| Catálogo, carta QR y pedidos por WhatsApp | Sí | Sí |
| Reporte del día e historial de turnos | Sí | Sí |
| Mesas, cuentas con nombre, mover consumos y dividir la cuenta | No | Sí |
| Comandas de barra y cocina | No | Sí |
| Cajas sugeridas al dar de alta | 2 | 6 |
| Administradores | 1 | Hasta 3 |

Notas:

- El costo es **mensual y fijo**, sin comisiones por venta de parte de Tano.
- La cantidad de cajas es un dato propio de cada bar: el alta propone 2 (Estándar) o 6 (Premium), y se puede cambiar después ([Editar los datos](#9-editar-los-datos-del-bar)).
- Cambiar el plan en el panel **no cobra**: el cobro de la suscripción se gestiona por fuera del sistema. El panel registra el plan, el estado y las fechas.
- Detalle de lo que ve el bar en cada plan: ver el manual del bar.

## 3. Cómo se entra al panel

El panel tiene su propia dirección de ingreso, distinta a la de los bares: `/platform/login`.

![Ingreso del superadministrador](img/sa-ingreso-1.png)

**Figura 3.1 – Ingreso al panel.**

1. Escribí tu **email**.
2. Escribí tu **contraseña**.
3. Hacé clic en **Ingresar**.

Para salir, usá **Cerrar sesión** (arriba a la derecha, figura 4.1).

## 4. Lista de bares

**Qué es.** La pantalla inicial: todos los bares registrados con su plan, estado, cantidad de perfiles y fecha de alta.

![Lista de bares](img/sa-bares-1-lista.png)

**Figura 4.1 – Lista de bares.**

1. **Nuevo bar**: abre el formulario de alta.
2. Cada fila es un bar: nombre, email de acceso, dirección de la carta, **plan** (Estándar o Premium), **estado**, cantidad de **perfiles** y fecha de alta.
3. Hacé clic en el nombre de un bar para abrir su [detalle](#6-detalle-de-un-bar).
4. **Cerrar sesión**.

Cuando la fecha de vencimiento de la suscripción ya pasó, aparece la etiqueta **Vencido** junto al estado. Es solo un aviso: no bloquea al bar.

**Estados posibles de un bar:** *Prueba*, *Activo*, *Pago vencido* y *Cancelado*. Un bar *Cancelado* no puede iniciar sesión y su carta pública deja de mostrarse.

## 5. Dar de alta un bar

**Qué hace.** Crea en un solo paso todo lo que el bar necesita para empezar: el negocio, sus accesos, el plan, los roles base, una **Caja Principal** y el primer **Administrador**.

![Formulario de alta de un bar](img/sa-bares-2-alta.png)

**Figura 5.1 – Nuevo bar.**

Datos del bar:

1. **Nombre del bar**.
2. **Slug de la carta**: parte final de la dirección pública de la carta (`/m/<slug>`). Solo minúsculas, números y guiones.
3. **WhatsApp** (opcional): número que recibe los pedidos de la carta, solo dígitos y con código de país.

Acceso del local:

4. **Email de acceso**: con este correo el bar conecta sus dispositivos.
5. **Contraseña** (mínimo 8 caracteres).

Plan y cajas:

6. Tarjeta **Estándar** ($50.000/mes).
7. Tarjeta **Premium** ($70.000/mes). Cada tarjeta resume lo que incluye el plan.
8. **Tope de cajas**: cuántas cajas puede crear el bar. Se completa solo según el plan y se puede modificar.

Primer administrador:

9. **Nombre** de la persona.
10. **PIN** y su confirmación (de 4 a 6 números).
11. **Generar PIN**: propone un PIN al azar y lo muestra para que se lo comuniques al cliente.
12. **Crear bar**.

Al terminar, el bar queda **Activo**, con fecha de inicio igual al día del alta, y listo para que entre su Administrador.

## 6. Detalle de un bar

Se abre desde la lista. Reúne todo lo que se puede administrar de ese cliente.

![Detalle de un bar](img/sa-detalle-1.png)

**Figura 6.1 – Detalle de un bar.**

1. **Cambiar plan, estado o fechas**: ver [Suscripción](#7-suscripción-plan-estado-y-fechas).
2. **Dar de baja**: ver [Baja y reactivación](#8-dar-de-baja-y-reactivar-un-bar).
3. **Editar** los datos del bar: ver [Editar los datos](#9-editar-los-datos-del-bar).
4. **Agregar administrador**: se deshabilita cuando se llegó al tope del plan (la leyenda "Administradores: N de M" lo indica).
5. **Administrar** un perfil: cambiar su rol o activarlo/desactivarlo.
6. **Blanquear PIN**: asigna un PIN nuevo a esa persona.

La sección **Suscripción** muestra el plan, el estado, el inicio y el vencimiento; **Datos del bar** muestra el email de acceso, la dirección de la carta (con enlace para abrirla), el WhatsApp, las cajas usadas ("2 de 2") y la fecha de alta.

## 7. Suscripción: plan, estado y fechas

**Qué hace.** Cambia el plan del bar, su estado y las fechas de inicio y vencimiento.

![Cambiar plan, estado o fechas](img/sa-detalle-2-suscripcion.png)

**Figura 7.1 – Suscripción.**

1. Tarjeta **Estándar**.
2. Tarjeta **Premium**. La tarjeta marcada es el plan actual; elegí otra para cambiarlo.
3. **Estado**: *Prueba*, *Activo*, *Pago vencido* o *Cancelado*.
4. **Inicio**: fecha en que comienza la suscripción.
5. **Vencimiento**: fecha en que vence (opcional).
6. **Guardar**.

Cosas a tener en cuenta:

- **El vencimiento es solo informativo.** Cuando pasa, el bar se marca como **Vencido** en la lista y en el detalle, pero **no se bloquea** automáticamente. Para cortar el acceso hay que usar [Dar de baja](#8-dar-de-baja-y-reactivar-un-bar) o pasar el estado a *Cancelado*.
- **Bajar de plan conserva a los administradores existentes**: no se quita a nadie, pero tampoco se podrán sumar más hasta volver bajo el tope.
- Al **subir a Premium**, el bar ve habilitadas Mesas, Barra y Cocina.

## 8. Dar de baja y reactivar un bar

**Qué hace.** *Dar de baja* pasa el bar a **Cancelado**: no puede iniciar sesión y su carta pública deja de mostrarse. **No se borra ningún dato**, y el bar se puede reactivar cuando quiera.

![Confirmar la baja](img/sa-detalle-4-baja.png)

**Figura 8.1 – Dar de baja.**

1. Hacé clic en **Dar de baja** (en el detalle y de nuevo en esta confirmación).

Para **reactivar**, en el detalle de un bar cancelado aparece el botón **Reactivar**, que lo vuelve a dejar **Activo**.

## 9. Editar los datos del bar

**Qué hace.** Modifica los datos del negocio. El email de acceso y la dirección de la carta **no** se cambian desde acá.

![Editar datos del bar](img/sa-detalle-3-editar.png)

**Figura 9.1 – Editar datos.**

1. **Nombre del bar**.
2. **WhatsApp** (solo dígitos, con código de país; vacío para quitarlo).
3. **Tope de cajas**: no puede ser menor a las cajas que el bar ya creó (el texto debajo indica cuántas tiene).
4. **Notas internas**: solo las ve el equipo de Tano (por ejemplo, condiciones comerciales).
5. **Guardar**.

---

## 10. Administrar las personas del bar

Cada bar tiene personas (perfiles) con un rol. Desde el panel se controlan los **Administradores** y, si hace falta, cualquier otro perfil.

**Tope de administradores:** Estándar 1, Premium hasta 3. El tope cuenta a todos los que hayan tenido el rol de Administrador (activos o no), y se aplica tanto en el panel como dentro del bar.

### Agregar un administrador

![Agregar administrador](img/sa-perfil-3-agregar-admin.png)

**Figura 10.1 – Agregar administrador.**

1. Escribí el **nombre**.
2. Escribí un **PIN** de 4 a 6 números.
3. **Confirmá el PIN**.
4. **Generar PIN**: propone uno al azar.
5. **Agregar**.

### Cambiar el rol o desactivar un perfil

![Administrar un perfil](img/sa-perfil-1-administrar.png)

**Figura 10.2 – Administrar un perfil.**

1. Elegí el nuevo **rol**.
2. **Guardar rol** (respeta el tope de administradores).
3. **Desactivar perfil**: la persona queda sin acceso y se desconecta de los dispositivos donde estaba. Si el perfil está inactivo, el botón pasa a **Activar perfil**. Ojo: desactivar a un administrador **no libera su lugar** en el plan.

### Blanquear un PIN

Sirve cuando alguien olvidó su PIN o el perfil quedó bloqueado por intentos fallidos.

![Blanquear PIN](img/sa-perfil-2-blanquear.png)

**Figura 10.3 – Blanquear PIN.**

1. Escribí el **nuevo PIN**.
2. **Confirmalo**.
3. Hacé clic en **Blanquear PIN**. Se borran los intentos fallidos y el desbloqueo es inmediato; la persona se desconecta de los dispositivos donde estaba y tendrá que volver a elegir su perfil.

---

## 11. Lo que el panel todavía no hace

- **Cobro de la suscripción:** el panel registra plan, estado y fechas, pero no cobra ni factura.
- **Vencimiento automático:** la fecha de vencimiento es informativa; no suspende al bar por sí sola.
- **Cambiar la contraseña del negocio o el email de acceso** desde el panel.
- **Eliminar un bar:** solo se da de baja (no se borran datos).
