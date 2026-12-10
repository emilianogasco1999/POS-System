//// ==========================================
//// BAR POS SAAS - MULTI-TENANT + SUPERADMIN
//// Stack: PostgreSQL + Node/Express + React
//// ==========================================

Enum subscription_status {
trial
active
past_due
cancelled
}

Enum user_role {
admin
barra
}

Enum shift_status {
open
closed
}

Enum payment_method {
cash
transfer
card
qr
}

Enum order_status {
completed
cancelled
}

//// ------------------------------------------
//// 0. SUPER_ADMINS (Dueños de la plataforma SaaS)
//// Tabla exclusiva para vos y tu equipo. Permite ingresar al panel global
//// para dar de alta nuevos bares (tenants), editar usuarios/PINs de clientes
//// y activar, pausar o cancelar sus suscripciones.
//// ------------------------------------------
Table super_admins {
id int [pk, increment]
full_name varchar(120) [not null]
email varchar(150) [unique, not null, note: 'Login exclusivo del panel SuperAdmin']
password_hash varchar(255) [not null]
is_active boolean [default: true]
last_login_at timestamp
created_at timestamp [default: `now()`]

Note: '''
Usuarios administradores de la plataforma SaaS (nosotros). Tienen acceso global para crear tenants, editar perfiles dentro de cada tenant y gestionar subscription_status.
'''
}

//// ------------------------------------------
//// 1. TENANTS (Cuenta principal del dueño de cada bar)
//// Tabla para crear el cliente/bar principal (ej: dueno@gmail.com).
//// En base a este tenant_id se crean y aislan los perfiles, barras, bebidas y ventas.
//// Su estado de suscripción lo controla el SuperAdmin.
//// ------------------------------------------
Table tenants {
id int [pk, increment]
business_name varchar(120) [not null]
email varchar(150) [unique, not null, note: 'Login principal del dueño del bar']
password_hash varchar(255) [not null]
subscription_status subscription_status [not null, default: 'trial']
max_bars int [not null, default: 2, note: 'Límite de barras según plan contratado']
trial_ends_at timestamp
internal_notes text [note: 'Notas internas del SuperAdmin sobre este cliente (ej: WhatsApp, fecha de pago)']
created_at timestamp [default: `now()`]

Note: '''
Tabla para crear el usuario principal de cada bar. En base a este tenant_id se crean y aislan sus perfiles, barras, bebidas y ventas.
'''
}

//// ------------------------------------------
//// 2. PROFILES (Perfiles operativos con PIN dentro de cada bar)
//// Tabla con 2 roles: "admin" y "barra".
//// Permite crear varios usuarios dentro de un tenant para administrar el local
//// o atender las distintas barras entrando rápido con PIN.
//// ------------------------------------------
Table profiles {
id int [pk, increment]
tenant_id int [not null]
name varchar(80) [not null, note: 'Ej: Admin Principal, Cajero Barra 1']
role user_role [not null]
pin_hash varchar(255) [not null, note: 'PIN numérico de 4-6 dígitos hasheado']
is_active boolean [default: true]
created_at timestamp [default: `now()`]

Indexes {
(tenant_id, role)
}

Note: '''
Tabla con 2 roles (admin y barra). Permite crear varios usuarios operativos dentro de un tenant con acceso por PIN para administrar o atender las diferentes barras.
'''
}

//// ------------------------------------------
//// 3. BARS (Barras físicas del local)
//// Tabla para crear múltiples barras dentro de un tenant (Barra 1, Barra 2, VIP)
//// y llevar el control operativo y de caja por separado.
//// ------------------------------------------
Table bars {
id int [pk, increment]
tenant_id int [not null]
name varchar(80) [not null, note: 'Ej: Barra 1, Barra 2, Barra VIP']
is_active boolean [default: true]
created_at timestamp [default: `now()`]

Indexes {
(tenant_id, name) [unique]
}

Note: '''
Tabla para crear múltiples barras físicas dentro del local (Barra 1, Barra 2, etc.) y llevar el control independiente de cada una.
'''
}

//// ------------------------------------------
//// 4. DRINKS (Catálogo de bebidas y tragos)
//// Guarda nombre, precio, detalle e imagen ya subida de cada bebida del bar.
//// ------------------------------------------
Table drinks {
id int [pk, increment]
tenant_id int [not null]
name varchar(120) [not null]
description text [note: 'Detalle opcional de la bebida']
price numeric(12, 2) [not null, check: `price >= 0`]
image_url varchar(500) [note: 'URL de la imagen ya subida']
is_available boolean [default: true, note: 'Permite pausar bebidas sin borrar historial']
created_at timestamp [default: `now()`]
updated_at timestamp [default: `now()`]

Indexes {
(tenant_id, is_available)
}

Note: '''
Catálogo de bebidas del bar. Guarda nombre, precio, detalle e imagen ya subida para mostrar en el POS.
'''
}

//// ------------------------------------------
//// 5. CASH_SHIFTS (Apertura y cierre de caja por barra)
//// Controla la plata inicial al abrir barra y calcula diferencias al cerrar turno.
//// ------------------------------------------
Table cash_shifts {
id int [pk, increment]
tenant_id int [not null]
bar_id int [not null]
opened_by int [not null, note: 'Perfil que abrió la caja']
closed_by int [note: 'Perfil que cerró la caja']
opening_cash numeric(12, 2) [not null, default: 0, check: `opening_cash >= 0`, note: 'Plata inicial en efectivo al abrir']
expected_cash numeric(12, 2) [note: 'opening_cash + ventas en efectivo del turno']
declared_cash numeric(12, 2) [note: 'Efectivo físico contado al cerrar']
cash_difference numeric(12, 2) [note: 'declared_cash - expected_cash (sobrante o faltante)']
status shift_status [not null, default: 'open']
notes text
opened_at timestamp [not null, default: `now()`]
closed_at timestamp

Indexes {
(tenant_id, bar_id, status)
}

Note: '''
Controla la apertura y cierre de caja de cada barra. Registra el efectivo inicial, calcula lo esperado según las ventas y guarda la diferencia al cerrar el turno.
'''
}

//// ------------------------------------------
//// 6. ORDERS (Cabecera de venta / Ticket)
//// Registra cada venta con su número de ticket correlativo, fecha/hora, barra y total.
//// ------------------------------------------
Table orders {
id int [pk, increment]
tenant_id int [not null]
bar_id int [not null]
cash_shift_id int [not null]
created_by int [not null]
ticket_number int [not null, note: 'Correlativo independiente por cada tenant para imprimir']
payment_method payment_method [not null, default: 'cash']
total_amount numeric(12, 2) [not null, check: `total_amount >= 0`]
status order_status [not null, default: 'completed']
created_at timestamp [not null, default: `now()`]

Indexes {
(tenant_id, ticket_number) [unique]
(tenant_id, cash_shift_id, status)
(tenant_id, bar_id, created_at)
}

Note: '''
Cabecera de cada venta/ticket. Contiene el número de ticket a imprimir, fecha/hora, barra, turno de caja asociado, medio de pago y total.
'''
}

//// ------------------------------------------
//// 7. ORDER_ITEMS (Detalle de bebidas por ticket)
//// Congela nombre y precio de cada bebida vendida para mantener intacto el historial.
//// ------------------------------------------
Table order_items {
id int [pk, increment]
tenant_id int [not null]
order_id int [not null]
drink_id int [not null]
drink_name_snapshot varchar(120) [not null, note: 'Nombre congelado al momento de la venta']
unit_price numeric(12, 2) [not null, check: `unit_price >= 0`, note: 'Precio congelado al momento de la venta']
quantity int [not null, default: 1, check: `quantity > 0`]
subtotal numeric(12, 2) [not null, check: `subtotal >= 0`]

Indexes {
(tenant_id, order_id)
}

Note: '''
Detalle de cada venta (renglones del ticket). Congela nombre y precio unitario al momento del cobro para mantener intacto el historial y las reimpresiones.
'''
}

//// ==========================================
//// RELACIONES (FOREIGN KEYS)
//// ==========================================
Ref: profiles.tenant_id > tenants.id
Ref: bars.tenant_id > tenants.id
Ref: drinks.tenant_id > tenants.id
Ref: cash_shifts.tenant_id > tenants.id
Ref: orders.tenant_id > tenants.id
Ref: order_items.tenant_id > tenants.id

Ref: cash_shifts.bar_id > bars.id
Ref: cash_shifts.opened_by > profiles.id
Ref: cash_shifts.closed_by >? profiles.id

Ref: orders.bar_id > bars.id
Ref: orders.cash_shift_id > cash_shifts.id
Ref: orders.created_by > profiles.id

Ref: order_items.order_id > orders.id [delete: cascade]
Ref: order_items.drink_id > drinks.id
