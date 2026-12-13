# Tano - Sistemas para bar — Producto

> Documento de producto. Define qué es Tano, para quién es, qué planes ofrece y cómo funciona cada actor dentro del sistema.
> Contexto de mercado: [`../fudo-product.md`](../fudo-product.md) (análisis de Fudo, referencia, no especificación a copiar).
> Última actualización: 2026-12-10.

## 1. Visión

Tano es un sistema de punto de venta (POS) web, multi-negocio (SaaS), para **bares que venden bebidas y comidas**. Resuelve la operación diaria: tomar pedidos, enviarlos a barra o cocina, cobrar, cerrar la caja y entender qué se vendió. Suma canales propios de venta (carta QR y pedido web por WhatsApp) sin depender de apps con comisión.

### Principios de producto

- **Solo web.** Funciona en navegador de escritorio, tablet y celular. Sin apps nativas.
- **100 % online.** No hay modo offline.
- **Modelo de dominio general.** El primer cliente es el bar, pero el modelo (producto, pedido, caja, mesa) no queda atado a bebidas, para poder crecer a otros rubros gastronómicos.
- **Simple antes que completo.** Se priorizan los flujos que usa un bar todos los días.

### Fuera de alcance (por ahora)

- Boliches: entradas, pulseras, cashless.
- Happy hour y listas de precios por horario.
- Recetas, costeo y stock por receta.
- App nativa y modo offline.
- Integración con PedidosYa, Rappi u otras apps de delivery de terceros.
- Agentes de IA.

## 2. Glosario

| Término de negocio | Entidad actual en código | Descripción |
|---|---|---|
| **Plataforma** | — | Tano como servicio. La administra el superadministrador. |
| **Superadministrador** | `SuperAdmin` | Persona del equipo de Tano que da de alta y gestiona negocios. |
| **Negocio** | `Tenant` | Cliente de Tano: un bar con su cuenta, plan y suscripción. |
| **Caja / punto de venta** | `CashRegister` | Lugar físico donde se cobra y que tiene su propio turno de caja (ej. "Barra principal", "Barra patio"). |
| **Estación** | — (a crear) | Destino de preparación de un producto: `bar` (barra) o `kitchen` (cocina). |
| **Usuario operativo** | `Profile` | Persona que opera el POS dentro de un negocio. Ingresa con PIN. |
| **Producto** | `Product` | Ítem vendible: bebida o comida, dentro de una `Category` y con estación `bar` o `kitchen`. |
| **Pedido / venta** | `Order` + `OrderItem` | Conjunto de ítems vendidos con su cobro. |
| **Turno de caja** | `CashShift` | Período entre la apertura y el cierre de una caja. |
| **Mesa / cuenta abierta** | — (a crear) | Consumo que se acumula antes de cobrarse (Premium). |

## 3. Segmento y propuesta de valor

**Cliente objetivo:** bares pequeños y medianos que venden bebidas y comidas, con una o varias barras de cobro y una cocina.

**Problemas que resuelve:**

1. Cobrar rápido en barra sin errores de cálculo ni vuelto.
2. Que la cocina reciba los pedidos de comida sin papelitos.
3. Saber cuánta plata debe haber en la caja y detectar diferencias.
4. Recibir pedidos para retirar o delivery sin pagar comisiones a terceros.
5. Cobrar con QR de Mercado Pago sin cargar montos a mano.

## 4. Planes

Dos planes. La facturación electrónica es un módulo opcional y aparte.

| Funcionalidad | Estándar | Premium |
|---|:---:|:---:|
| Venta por mostrador | ✅ | ✅ |
| Catálogo: categorías y productos (bebidas y comidas) con estación | ✅ | ✅ |
| Nota libre por ítem ("sin cebolla") | ✅ | ✅ |
| Caja: apertura, cierre, arqueo ciego, ingresos y egresos | ✅ | ✅ |
| Usuarios ilimitados con PIN | ✅ | ✅ |
| Roles con permisos editables | ✅ | ✅ |
| Ticket impreso (no fiscal, 80 mm) | ✅ | ✅ |
| Carta QR pública (solo lectura) | ✅ | ✅ |
| Pedido web enviado por WhatsApp | ✅ | ✅ |
| Cobro con QR de Mercado Pago | ✅ | ✅ |
| Reporte del día (ventas por medio de pago, productos más vendidos) | ✅ | ✅ |
| Cajas simultáneas | 1 | Varias |
| **Mesas y cuentas abiertas** (dividir cuenta, mover consumos) | — | ✅ |
| **Comandas por estación** (pantalla de barra y de cocina) | — | ✅ |
| Gastos | — | ✅ |
| Reportes avanzados y exportación a Excel | — | ✅ |
| **Módulo:** facturación electrónica ARCA | Opcional | Opcional |

**Precios (mensuales):** Estándar $50.000 y Premium $70.000. Referencia de mercado en `fudo-product.md`.

**Administradores por negocio:** Estándar hasta 1 y Premium hasta 3, contando al creado junto con el negocio y a todos los que se hayan creado, estén activos o no. El tope rige en la plataforma y dentro del bar: con el tope alcanzado, el rol Administrador no se asigna a nadie más. Los administradores son los dueños del negocio; el resto del equipo usa los demás roles, que no tienen límite.

**Regla de producto:** una funcionalidad Premium en un negocio Estándar se muestra bloqueada con invitación a mejorar el plan, nunca oculta sin explicación.

## 5. Actores

### 5.1 Superadministrador (plataforma)

Persona del equipo de Tano. Ingresa a un panel propio, separado del POS.

**Puede:**

- Crear un negocio: nombre, email del dueño, plan, límite de cajas y fin de prueba.
- Cambiar el plan de un negocio (Estándar ↔ Premium) y activar el módulo de facturación.
- Cambiar el estado de suscripción: `trial` → `active` → `past_due` → `cancelled`.
- Suspender un negocio. Un negocio suspendido no puede operar el POS, pero no pierde datos.
- Dejar notas internas sobre el negocio.
- Ver el listado de negocios con su plan, estado y fecha de alta.

**No puede:** operar el POS de un negocio ni ver sus ventas en detalle (privacidad del cliente).

### 5.2 Negocio (cuenta del dueño)

El dueño ingresa con email y contraseña. Es la cuenta administradora del negocio.

**Configura:**

- Datos del negocio: nombre, logo, dirección, teléfono de WhatsApp para pedidos.
- Cajas: alta, edición y baja, dentro del límite de su plan.
- Catálogo: categorías y productos.
- Usuarios operativos y sus PIN.
- Roles y permisos.
- Medios de pago habilitados y la cuenta de Mercado Pago.
- Carta QR y pedido web: activación, horarios y mensaje de bienvenida.

### 5.3 Usuarios operativos y roles

Cada usuario operativo pertenece a un negocio, tiene un nombre y un PIN de 4 a 6 dígitos, y tiene **un rol**. Ingresa al POS eligiendo su nombre y tecleando el PIN.

**Roles base** (vienen precargados en cada negocio y se pueden editar):

| Rol | Uso típico |
|---|---|
| Administrador | Dueño o encargado general. Acceso total. |
| Encargado | Supervisa el turno. Anula ventas, autoriza descuentos y cierra la caja. |
| Cajero | Cobra en mostrador y abre y cierra su caja. |
| Mozo | Toma pedidos en mesas (Premium). No cobra salvo que se le permita. |
| Barra | Ve y despacha las comandas de barra (Premium). |
| Cocina | Ve y despacha las comandas de cocina (Premium). |

**Permisos editables.** El administrador puede crear roles nuevos y editar los permisos de cualquier rol, salvo el rol Administrador, que siempre tiene acceso total. Catálogo de permisos:

| Grupo | Permiso |
|---|---|
| Ventas | Crear venta · Aplicar descuento · Anular venta · Reimprimir ticket |
| Caja | Abrir caja · Cerrar caja · Ver monto esperado (arqueo no ciego) · Registrar ingreso o egreso |
| Mesas (Premium) | Abrir mesa · Mover consumos · Dividir cuenta · Cobrar mesa |
| Comandas (Premium) | Ver comandas de barra · Ver comandas de cocina · Marcar comanda lista |
| Catálogo | Ver productos · Crear y editar productos · Cambiar disponibilidad |
| Pedidos web | Ver pedidos entrantes · Aceptar o rechazar pedido |
| Reportes | Ver reporte del día · Ver reportes avanzados (Premium) · Exportar |
| Gastos (Premium) | Registrar gasto · Ver gastos |
| Configuración | Gestionar usuarios · Gestionar roles · Gestionar cajas · Configurar negocio |

Acciones sensibles (anular venta, descuento manual, cierre con diferencia) pueden requerir el **PIN de un usuario con permiso** aunque la operación la inicie otro.

### 5.4 Cliente final (comensal)

No tiene cuenta. Interactúa solo por los canales públicos:

- Escanea el QR del bar y ve la carta.
- Arma un pedido para retirar o delivery desde la web y lo confirma; el pedido llega al bar por WhatsApp.
- Paga con el QR de Mercado Pago que le muestra el cajero.

## 6. Funcionamiento

### 6.1 Alta de un negocio

1. El superadministrador crea el negocio con plan y fecha de fin de prueba.
2. El dueño recibe sus credenciales e ingresa.
3. El sistema precarga los roles base y una caja por defecto.
4. El dueño carga su catálogo, sus usuarios y sus medios de pago.

### 6.2 Turno de caja

1. Un usuario con permiso elige una caja y la **abre** declarando el efectivo inicial.
2. Durante el turno, todas las ventas cobradas y los movimientos de caja quedan asociados a ese turno.
3. Al **cerrar**, el usuario declara el efectivo contado. En **arqueo ciego** no ve el monto esperado antes de declarar.
4. El sistema calcula la diferencia (declarado − esperado) y la registra con quién cerró.
5. Una caja no puede tener dos turnos abiertos a la vez.

### 6.3 Venta por mostrador

1. El cajero agrega productos al carrito (con nota opcional por ítem).
2. Elige el medio de pago: efectivo (con cálculo de vuelto), transferencia, tarjeta o QR de Mercado Pago.
3. Al confirmar, la venta queda pagada, con número de ticket correlativo por negocio, y se imprime el ticket.
4. Los ítems guardan el nombre y el precio del momento de la venta; un cambio de precio posterior no altera ventas pasadas.

### 6.4 Pedido web por WhatsApp

1. El negocio activa su carta pública en `/m/{slug}` y la difunde con un QR.
2. El cliente arma su pedido, indica nombre, teléfono y si es para retirar o delivery (con dirección).
3. Al confirmar, **primero** se guarda el pedido en Tano con estado `pending`, y **después** se abre WhatsApp con el pedido completo como mensaje al número del negocio.
4. El pedido aparece en el POS como pedido entrante. El personal lo acepta (pasa a la cola de preparación) o lo rechaza.
5. El cobro se registra cuando se entrega o se paga.

> Fase inicial: sin IA y sin API oficial de WhatsApp. Se usa un enlace `wa.me` con el texto armado.

### 6.5 Cobro con QR de Mercado Pago

1. El negocio vincula su cuenta de Mercado Pago.
2. Al cobrar con QR, Tano genera un QR por el monto exacto de la venta.
3. Mercado Pago notifica el pago a Tano y la venta se marca como pagada automáticamente.
4. Si el pago no llega en un tiempo razonable, el cajero puede cancelar el intento y cobrar con otro medio.

### 6.6 Mesas y comandas (Premium)

1. El mozo abre una mesa o una cuenta con nombre y va sumando ítems.
2. Al enviar los ítems, cada uno va a la pantalla de su estación: bebidas a barra y comidas a cocina.
3. Barra y cocina marcan cada comanda como lista; el mozo ve qué está listo para llevar.
4. La cuenta se puede dividir o mover consumos a otra mesa antes de cobrar.
5. Al cobrar, la mesa se libera y la venta queda asociada al turno de caja abierto.

### 6.7 Facturación electrónica (módulo opcional, fase final)

Emisión de comprobantes por los servicios web de ARCA, asociados a cada venta. Se define en detalle cuando se planifique el MVP5.

## 7. Métricas de éxito (propuestas)

- Tiempo medio para cobrar una venta de mostrador: menos de 20 segundos.
- Turnos cerrados con diferencia de caja: tendencia a la baja.
- Porcentaje de ventas que entran por canal propio (QR y web).
- Negocios en prueba que pasan a `active`.

## 8. Decisiones abiertas

1. ~~Renombrar `Bar` → `CashRegister`~~ ✅ Resuelto: renombrado a `CashRegister`.
2. ~~Precios de los planes Estándar y Premium~~ ✅ Resuelto: $50.000 y $70.000 por mes.
3. Duración del período de prueba.
4. Si la cuenta abierta simple (sin mapa de mesas) entra en Estándar.
5. Contenido legal del ticket no fiscal.
