# Tano POS: manual de usuario del plan Estándar

Guía para usar Tano en un bar con plan Estándar: dónde está cada opción, cómo se usa y para qué sirve en el día a día. Estado: 2026-12-12, `main`.

Los textos entre comillas (por ejemplo, "Abrir Turno") son exactamente los que aparecen en pantalla.

## 1. Conceptos clave

| Concepto | Qué es | Ejemplo real |
|---|---|---|
| **Local** | La cuenta del bar (email y contraseña). Se conecta una vez por dispositivo. | La tablet del mostrador queda vinculada a "La Esquina Cervecería". |
| **Perfil** | Cada persona del equipo, con su PIN de 4 a 6 dígitos. | Vale entra con su PIN para cobrar; Paula, con el suyo, para cerrar la caja. |
| **Rol** | Define qué ve y qué puede hacer cada perfil. | Un cajero no ve Reportes ni Configuración. |
| **Caja** | Un punto de cobro físico. El plan Estándar trae hasta 2. | "Caja Principal" en el mostrador y "Barra Patio" afuera. |
| **Turno** | El período en que una caja está abierta, desde que se cuenta el efectivo inicial hasta el cierre. | Turno noche: abre a las 19 con $20.000 de cambio y cierra a las 3. |
| **Jornada** | El día comercial: de 06:00 a 06:00. | Una venta del sábado a las 2 de la mañana cuenta en el reporte del sábado. |

## 2. Qué incluye el plan Estándar

- Perfiles con PIN, roles y permisos editables.
- Catálogo de categorías y productos.
- Venta por mostrador con notas por ítem.
- Cobro en efectivo con vuelto, tarjeta, transferencia, QR manual y QR de Mercado Pago (este último si se vincula la cuenta).
- Ticket imprimible, reimpresión y anulación de ventas.
- Cajas y turnos con arqueo ciego, e ingresos y egresos de efectivo.
- Historial de turnos con diferencias de caja.
- Reporte del día.
- Carta QR pública y pedidos por WhatsApp, con bandeja de "Pedidos web".

**No incluye** (es Premium): Mesas, cuentas con nombre, dividir la cuenta y comandas de Barra y Cocina.

## 3. Ingresar al sistema

### 3.1 Conectar el local (una vez por dispositivo)

1. Abrir `http://localhost:3000`. Redirige a `/login`.
2. En "Ingresar al Local" ("Paso 1 de 2 · Local"), completar "Correo del local" y "Contraseña".
3. Tocar "Conectar Local". Aparece el mensaje "Local conectado: {nombre}".

> El formulario viene precargado con la cuenta demo (`demo@tano.local`). Borrarla y escribir el email del bar nuevo.

### 3.2 Entrar con el perfil

1. En "Acceso del equipo", elegir el perfil en la lista desplegable (muestra nombre y rol).
2. Escribir el PIN con el teclado en pantalla o el teclado físico.
3. Tocar "Iniciar Turno". Este botón solo inicia sesión; **no abre la caja**.
4. El sistema siempre lleva a **Cajas**.

### 3.3 Cambiar de persona o de local

- **Cambiar de persona:** abrir el menú (ícono de panel, arriba a la izquierda) y tocar "Cerrar sesión", al final. El local sigue conectado y la caja sigue abierta; la próxima persona entra con su PIN.
- **Cambiar de local:** en la pantalla del PIN, tocar "Cambiar local ({nombre})" arriba a la izquierda.

### 3.4 Bloqueos

| Situación | Qué pasa |
|---|---|
| PIN incorrecto | "PIN incorrecto. Intenta nuevamente." |
| 5 PIN incorrectos seguidos | El perfil queda bloqueado 5 minutos. Un administrador de Tano puede blanquear el PIN desde el panel de plataforma. |
| 15 intentos fallidos de login del local en 15 minutos | Se bloquean los intentos desde esa red por 15 minutos. |

**Ejemplo real:** un mozo nuevo prueba su PIN varias veces y bloquea su perfil. Espera 5 minutos o pide el blanqueo.

## 4. El menú

Se abre con el ícono de panel arriba a la izquierda. Cada persona ve solo lo que su rol permite.

| Opción | Para qué sirve | Quién la ve (roles base) |
|---|---|---|
| Caja | Vender y cobrar en el mostrador | Administrador, Encargado, Cajero |
| Pedidos web | Recibir pedidos de la carta QR | Administrador, Encargado, Cajero |
| Cajas | Abrir y cerrar turnos, movimientos de efectivo | Todos |
| Turnos | Historial de turnos cerrados | Administrador, Encargado |
| Productos | Catálogo | Administrador, Encargado |
| Reportes | Reporte del día | Administrador, Encargado |
| Equipo y Roles | Usuarios, PIN y permisos | Administrador |
| Configuración | Carta pública, QR, Mercado Pago | Administrador |
| Mesas, Barra, Cocina | Funciones Premium (aparecen con candado) | Administrador, Encargado |

Los avisos del sistema ("Venta registrada", "Producto actualizado", errores) aparecen abajo, en el centro de la pantalla, y se cierran solos a los pocos segundos o con la X.

Arriba, junto al título, una etiqueta verde muestra la caja y el turno en uso ("● Caja Principal · Turno #12"). "Pedidos web" muestra un número con los pedidos pendientes, que se actualiza cada 10 segundos.

## 5. Primera puesta en marcha (Administrador)

Orden recomendado para un bar recién creado:

1. **Cargar el catálogo** (sección 6).
2. **Crear el equipo** (sección 7).
3. **Crear la segunda caja**, si hace falta (sección 8.1).
4. **Configurar la carta pública y el WhatsApp** (sección 12).
5. **Vincular Mercado Pago**, opcional (sección 12.3).

## 6. Productos: armar la carta

**Dónde:** Menú → "Productos".

### 6.1 Crear una categoría

1. Tocar "Nueva Categoría" (arriba a la derecha).
2. Escribir el "Nombre" (por ejemplo, "Cervezas", "Tragos", "Hamburguesas").
3. Guardar. Si la categoría ya existe, aparece "No se pudo crear la categoría (¿ya existe?)".

### 6.2 Crear un producto

1. Tocar "Nuevo Producto".
2. Completar:
   - "Nombre": por ejemplo, "IPA pinta".
   - "Precio".
   - "Categoría": es un selector con búsqueda. Tocarlo, escribir unas letras (por ejemplo, "cer") y elegir con el mouse o con Enter.
   - "Se prepara en": "Barra" o "Cocina". En el plan Estándar es solo una etiqueta.
   - "Descripción (opcional)": se muestra en la carta QR.
   - "Disponible para venta".
3. Tocar "Guardar Producto".

### 6.3 Pausar un producto

Cada tarjeta tiene un interruptor. Al apagarlo, el producto queda "Pausado": desaparece de la Caja y de la carta QR, pero no se borra.

**Ejemplo real:** se termina el barril de IPA a las 23. El encargado pausa "IPA pinta" y nadie la puede vender ni pedir por WhatsApp. Al día siguiente la vuelve a activar.

### 6.4 Editar un producto

1. En la tarjeta del producto, tocar el lápiz ("Editar {nombre}").
2. Cambiar nombre, precio, categoría, estación, descripción o disponibilidad.
3. Tocar "Guardar Cambios".

Las ventas que ya se hicieron conservan el precio de ese momento: corregir un precio solo afecta a las ventas nuevas.

**Ejemplo real:** subió la pinta de IPA de $4.500 a $5.200. El encargado edita el producto y desde ese momento la Caja cobra $5.200, sin tocar los tickets de ayer.

### 6.5 Filtrar el catálogo

- Arriba de las tarjetas hay una fila de categorías ("Todas (12)", "Cervezas (5)", "Hamburguesas (3)"...). Tocar una muestra solo sus productos.
- Se combina con los filtros "Todos", "Disponibles", "Pausados" y el buscador "Buscar producto...".

### 6.6 Si cerrás un formulario con datos cargados

Al cerrar un formulario con cambios sin guardar (con la X, Esc, tocando afuera o "Cancelar") aparece "¿Cerrar sin guardar?" con "Seguir editando" y "Descartar". Esto vale para productos, categorías, cajas, roles y usuarios. Si el formulario está intacto, se cierra sin preguntar, y un formulario nuevo siempre abre vacío.

> **Limitaciones actuales:** no se pueden borrar productos ni categorías (solo pausar los productos) ni subir imágenes.

## 7. Equipo y Roles

**Dónde:** Menú → "Equipo y Roles". Tiene dos pestañas: "Roles y Permisos" y "Usuarios".

### 7.1 Crear una persona

1. Tocar "Nuevo Usuario" (arriba a la derecha).
2. Completar "Nombre", "Rol" (por defecto, Cajero) y "PIN (4 a 6 dígitos)".
3. Guardar. La persona ya puede entrar desde la pantalla de perfiles.

### 7.2 Cambiar el PIN o el rol

En la pestaña "Usuarios", tocar "Editar / PIN" en la fila de la persona. En "Nuevo PIN" escribir el nuevo, o dejarlo vacío para mantener el actual.

### 7.3 Dar de baja a alguien

Apagar el interruptor de "Estado" en su fila. Queda "Inactivo" y ya no puede entrar. No se borra, para no perder el historial de sus ventas.

**Ejemplo real:** un cajero deja de trabajar en el bar. Se lo desactiva y sus turnos siguen apareciendo en el historial con su nombre.

### 7.4 Cuántos administradores puede tener el bar

Los administradores son los dueños del negocio. El plan Estándar permite **1** (el que se crea junto con el bar) y el Premium permite **3**. El tope cuenta a todos los que hayan tenido el rol, estén activos o no: desactivar un administrador no libera su lugar. Con el tope alcanzado, en "Nuevo Usuario" y "Editar" el rol "Administrador" aparece como "Administrador (límite del plan)" y no se puede elegir. Los demás roles (Encargado, Cajero, etc.) no tienen límite. Para sumar otro administrador hay que pasar de plan o pedírselo a Tano.

### 7.5 Roles útiles en el plan Estándar

| Rol | Qué puede hacer |
|---|---|
| Administrador | Todo. No se puede editar. |
| Encargado | Todo menos Configuración, Equipo y Roles y crear cajas. Ve el monto esperado al cerrar, hace ingresos y egresos, y ve Turnos, Reportes y Productos. |
| Cajero | Vender, cobrar, anular, reimprimir, abrir y cerrar turno (con arqueo ciego) y atender Pedidos web. No hace ingresos ni egresos sin autorización. |

Mozo, Barra y Cocina existen pero usan funciones Premium; en el Estándar no tienen tareas.

### 7.6 Ajustar permisos o crear un rol

1. En "Roles y Permisos", elegir un rol de la lista.
2. Marcar o desmarcar permisos y tocar "Guardar permisos".
3. Para un rol nuevo, tocar "Nuevo Rol", ponerle nombre y luego marcar sus permisos (empieza sin ninguno).

**Ejemplo real:** un "Cajero senior" que además pueda registrar egresos (pagarle al proveedor de hielo) sin llamar al encargado. Se crea el rol con los permisos del Cajero más "Registrar ingreso o egreso".

> Los permisos "Aplicar descuento", "Ver reportes avanzados", "Exportar", "Registrar gasto" y "Ver gastos" aparecen en la lista pero todavía no hacen nada.

## 8. Cajas y turnos

**Dónde:** Menú → "Cajas". Es la pantalla a la que llega todo el mundo al iniciar sesión.

Filtros: "Todas", "Turno Abierto", "Disponibles".

### 8.1 Crear una caja (solo Administrador)

1. Tocar "Nueva Caja".
2. Escribir el "Nombre" (por ejemplo, "Barra Patio") y dejar activo "Estado activo".
3. Debajo se ve "Límite de tu plan: X de Y cajas creadas." El Estándar permite 2.
4. Tocar "Crear Caja".

### 8.1.1 Editar una caja (solo Administrador)

En la tarjeta de la caja, tocar el lápiz ("Editar {nombre}"). Se puede cambiar el "Nombre" y activar o desactivar la caja ("Estado activo"). Una caja desactivada muestra "Deshabilitada" y no permite abrir turnos; sus turnos anteriores se conservan.

No se puede desactivar una caja con turno abierto: el interruptor aparece bloqueado con el aviso "Cerrá el turno abierto para poder desactivarla.".

### 8.2 Abrir el turno

1. En la tarjeta de la caja, tocar "Abrir Turno".
2. Escribir el "Efectivo inicial (ARS)", es decir, el cambio con el que arranca la caja.
3. Tocar "Abrir Caja e Ingresar". Lleva directo a la **Caja** para vender.

Si la caja ya tiene turno abierto, el botón dice "Entrar a Caja".

**Ejemplo real:** a las 19, Vale cuenta $20.000 en billetes chicos, abre el turno con ese monto y empieza a vender.

### 8.3 Registrar un ingreso o egreso de efectivo

1. En la tarjeta de la caja con turno abierto, tocar "Movimiento".
2. Elegir "Ingreso (+)" o "Egreso (−)", escribir "Monto" y "Motivo".
3. Tocar "Registrar".

Si el perfil no tiene permiso (el Cajero), aparece "Autorizar operación de caja": un encargado elige su nombre, escribe su PIN y toca "Autorizar".

**Ejemplos reales:**
- **Egreso:** se le pagan $15.000 en efectivo al proveedor de hielo. Motivo: "Pago hielo".
- **Ingreso:** el encargado agrega $10.000 de cambio a mitad de la noche. Motivo: "Refuerzo de cambio".

Así el efectivo esperado al cierre cuadra con lo que realmente hay.

### 8.4 Cerrar el turno (arqueo)

1. En la tarjeta de la caja, tocar "Cerrar".
2. Contar el efectivo físico y escribirlo en "Efectivo contado (ARS)". Opcional: "Notas".
3. Tocar "Confirmar Cierre".
4. Aparece el resultado: "Esperado", "Declarado" y "Diferencia" (en verde si da justo). Tocar "Listo".

**Arqueo ciego:** el Cajero **no ve** cuánto debería haber antes de contar; solo escribe lo que contó. El Encargado y el Administrador sí ven el desglose (caja inicial, ventas en efectivo, ingresos y egresos, esperado).

**Ejemplo real:** al cierre, Vale cuenta $187.500. El sistema esperaba $190.000: queda registrado un faltante de $2.500 a su nombre. Como no veía el esperado, no pudo "acomodar" el conteo.

> El cierre y los movimientos están en **Cajas**, no en la pantalla de **Caja**.

## 9. Caja: vender y cobrar

**Dónde:** Menú → "Caja". Hace falta un turno abierto (sección 8.2). Sin turno aparece el aviso "No tenés un turno de caja abierto…" con el botón "Ir a Cajas".

### 9.1 Armar el pedido

1. Tocar los productos de la grilla, o buscarlos en "Escribí para buscar bebida...".
2. Ajustar cantidades con + y − en "Orden Actual". "Vaciar" borra todo.
3. Opcional: escribir una nota por ítem en "Nota (ej: sin cebolla)".

**Atajos de teclado:** flechas para moverse, Espacio o Enter para agregar, `-` para quitar, Esc para limpiar la búsqueda y Ctrl+Enter para cobrar.

### 9.2 Cobrar

1. Tocar "Cobrar $X" (en el celular, la barra inferior "Cobrar").
2. En "Cobrar Orden", elegir el "Método de Pago":
   - **"Efectivo":** escribir el "Efectivo recibido" o usar los botones "Exacto", "$10.000", "$20.000" o "$50.000". El sistema muestra el "Vuelto a entregar".
   - **"Transf.", "Tarjeta" o "Pago QR":** solo registran el medio. El cobro se hace afuera del sistema (posnet, alias, QR propio del bar).
   - **"QR Mercado Pago":** solo si está vinculado (sección 9.4).
3. Tocar "Confirmar Cobro".
4. En "¡Venta Registrada!", tocar "Imprimir Ticket" o "Nueva Venta".

**Ejemplo real:** dos pintas y unas papas, $14.500. El cliente paga con $20.000: se toca "$20.000" y el sistema indica entregar $5.500 de vuelto.

> La impresión usa el diálogo de impresión del navegador. Para una impresora térmica de 80 mm, configurarla como impresora del sistema y elegirla en ese diálogo.

### 9.3 Reimprimir o anular una venta

1. Tocar "Ventas" (arriba a la derecha) para abrir "Ventas recientes".
2. En la venta:
   - "Reimprimir" vuelve a mostrar el ticket.
   - "Anular" pide un "Motivo (opcional)"; luego se toca "Confirmar Anulación".
3. Si el perfil no tiene permiso para anular, aparece "Autorizar anulación": un supervisor elige su nombre y escribe su PIN.

**Ejemplo real:** el cajero cobró una hamburguesa que el cliente no pidió. La anula con el motivo "Error de carga" y vuelve a cobrar lo correcto. La venta anulada queda marcada "Anulada" y no suma en el reporte.

### 9.4 Cobrar con QR de Mercado Pago

1. En "Cobrar Orden", elegir "QR Mercado Pago" y confirmar.
2. Aparece un QR por el monto exacto. El cliente lo escanea con su app.
3. La pantalla pasa de "Esperando el pago…" a "Pago aprobado" sola, sin que nadie toque nada.
4. Si el QR vence o falla: "Generar otro QR" o "Cobrar con otro medio".
5. Si se cierra la ventana antes de que pague, queda un aviso "Venta pendiente de cobro #N" con "Ver QR" y "Cobrar con otro medio".

**Ejemplo real:** un cliente quiere pagar con Mercado Pago. No hace falta tipear el monto en ningún lado y el cajero no tiene que mirar el celular del cliente para confirmar: el sistema se entera solo.

## 10. Pedidos web (carta QR + WhatsApp)

**Dónde:** Menú → "Pedidos web". Requiere tener configurado el WhatsApp (sección 12.1).

### 10.1 Cómo llega un pedido

1. El cliente escanea el QR de la mesa o entra a `http://localhost:3000/m/<dirección-del-bar>`.
2. Toca "Agregar" en los productos y luego "Ver pedido".
3. Completa "Nombre", "Teléfono", "Retiro" o "Delivery" (con "Dirección") y una nota opcional.
4. Toca "Confirmar y enviar por WhatsApp". El pedido **ya queda registrado en el sistema** y se abre WhatsApp con el mensaje armado.

### 10.2 La lista de pedidos

"Pedidos web" tiene dos pestañas: "Activos" e "Historial".

- **Activos:** una fila por pedido, con número, hora, cliente, resumen de ítems ("2× IPA, 1× Hamburguesa"), tipo (Retiro o Delivery) y total. Tocar la fila muestra el detalle: teléfono, dirección, notas por ítem y nota del pedido.
- **Filtros de "Activos":** por tipo ("Todos", "Retiro", "Delivery") y por estado ("Todos", "Pendientes", "Aceptados").

### 10.3 Aceptar o rechazar

En "Pendientes":
- **"Aceptar":** elegir la caja con turno abierto donde se registra y tocar "Aceptar pedido". Requiere un turno abierto.
- **"Rechazar":** escribir un "Motivo" opcional (por ejemplo, "sin stock") y tocar "Rechazar pedido".

### 10.4 Cobrar el pedido aceptado

En "Aceptados, listos para cobrar", tocar "Cobrar", elegir el medio de pago y "Confirmar cobro". La venta suma en el turno de la caja elegida.

**Ejemplo real:** un viernes a las 21, alguien pide por la carta dos hamburguesas para retirar. El cajero ve el número en "Pedidos web", acepta, la cocina prepara, y cuando el cliente pasa a buscar se cobra con "Cobrar".

> Desde Pedidos web no se imprime ticket. Para imprimirlo: Caja → "Ventas" → "Reimprimir".

### 10.5 Historial de pedidos web

En la pestaña "Historial" se ven todos los pedidos que llegaron por la carta, en cualquier estado: "Pendiente", "Aceptado", "Cobrado", "Rechazado" (con su motivo) y "Anulado". Los más nuevos van primero.

- **Filtros:** tipo, estado y un rango de fechas ("Desde" y "Hasta"). Cada fecha es una jornada (de 06:00 a 06:00).
- Si hay más de 20 pedidos, se navega con "Anterior" y "Siguiente".

**Ejemplo real:** un cliente dice que pidió el sábado y nunca le respondieron. El encargado abre "Historial", filtra por "Rechazado" o por la fecha y ve si se rechazó y por qué.

## 11. Control y reportes (Administrador y Encargado)

### 11.1 Turnos

**Dónde:** Menú → "Turnos".

- Filtros: "Desde", "Hasta" (por defecto, los últimos 14 días) y "Caja".
- La tabla muestra apertura, cierre, esperado, declarado y diferencia de cada turno cerrado.
- Tocar "#N · {caja}" abre el detalle: arqueo, ventas por medio de pago y movimientos de caja con su motivo.

**Ejemplo real:** el dueño revisa el lunes y ve que el turno del sábado tuvo un faltante de $2.500. En el detalle ve quién abrió y cerró, y que hubo un egreso de $15.000 "Pago hielo".

### 11.2 Reporte del día

**Dónde:** Menú → "Reportes".

- Elegir la "Fecha" arriba a la derecha. La jornada va de 06:00 a 06:00.
- Muestra "Total vendido", "Cantidad de ventas", "Ticket promedio", ventas por medio de pago y el "Top 10 productos más vendidos".

**Ejemplo real:** el sábado se vendieron 140 pintas de IPA y solo 8 de stout: conviene reponer más IPA para el próximo fin de semana. Si el ticket promedio bajó, quizá convenga una promo de combo.

> No hay exportación a Excel ni reportes de varios días todavía.

## 12. Configuración (solo Administrador)

**Dónde:** Menú → "Configuración".

### 12.1 Carta pública

- "Dirección de la carta": la parte final del link (por ejemplo, `la-esquina` da `/m/la-esquina`). Solo minúsculas, números y guiones.
- "WhatsApp para pedidos": el número con código de país, sin "+" (por ejemplo, `5493815551234`). **Sin este número la carta se ve, pero no recibe pedidos.**
- Tocar "Guardar cambios".

### 12.2 Código QR

Muestra el link de la carta y su QR. Tocar "Descargar QR", imprimir el PNG y pegarlo en las mesas o la barra.

### 12.3 Mercado Pago

1. En Mercado Pago, ir a **Tus integraciones → Credenciales de producción** y copiar el Access token.
2. Pegarlo en "Access token". Completar "Ciudad del local", "Provincia", "Latitud" y "Longitud". La "Clave secreta del webhook" es opcional.
3. Tocar "Vincular Mercado Pago".
4. Copiar la "Dirección de notificaciones (webhook)" con "Copiar" y pegarla en **Mercado Pago → Tus integraciones → Webhooks**, con el evento "Order".

Desde ese momento aparece "QR Mercado Pago" al cobrar. "Desvincular" lo quita.

> Mientras el QR está en pantalla, el sistema consulta el estado del pago a Mercado Pago cada pocos segundos, así que la confirmación automática funciona aunque Mercado Pago no pueda enviar notificaciones (por ejemplo, en `localhost`). El webhook sirve para confirmar pagos cuando nadie tiene la pantalla abierta.

## 13. Funciones Premium que se ven con candado

"Mesas", "Barra" y "Cocina" aparecen en el menú con un candado y la palabra "Premium". Al entrar se ve "Mesas es una función Premium" o "Comandas es una función Premium" con el texto "Escribinos para pasar a Premium".

## 14. Un día típico en el bar

| Hora | Quién | Qué hace | Dónde |
|---|---|---|---|
| 18:30 | Encargado | Pausa los productos que faltan | Productos |
| 19:00 | Cajero | Entra con su PIN y abre el turno con $20.000 | Cajas → "Abrir Turno" |
| 19:00–03:00 | Cajero | Vende y cobra | Caja |
| 21:00 | Cajero | Acepta y cobra pedidos de la carta QR | Pedidos web |
| 23:00 | Encargado | Autoriza un egreso para el proveedor de hielo | Cajas → "Movimiento" |
| 01:00 | Cajero | Anula un ticket mal cargado | Caja → "Ventas" → "Anular" |
| 03:00 | Cajero | Cuenta el efectivo y cierra a ciegas | Cajas → "Cerrar" |
| Día siguiente | Dueño | Revisa diferencias y ventas | Turnos y Reportes |

## 15. Limitaciones conocidas (para tener en cuenta en las pruebas)

1. No se pueden borrar productos ni categorías; solo pausar los productos.
2. No se pueden subir imágenes de productos.
3. El Cajero no ve "Turnos" en el menú, aunque podría ver la página.
4. Descuentos, gastos, exportación y reportes avanzados aparecen como permisos, pero no existen.
5. El login viene precargado con la cuenta demo y muestra el PIN demo.
6. El botón "Iniciar Turno" no abre la caja; solo inicia sesión.
7. "Ventas recientes" muestra las últimas 50 ventas de todo el bar, no solo las del turno abierto.
8. Si se llega al límite de cajas, el error aparece en inglés ("Plan limit reached…").
9. El cartel "Escribinos para pasar a Premium" no tiene link ni contacto.
