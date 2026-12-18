export const PERMISSIONS = [
  'orders.create',
  'orders.discount',
  'orders.void',
  'orders.reprint',
  'cash.open',
  'cash.close',
  'cash.view_expected',
  'cash.movements',
  'tables.open',
  'tables.move',
  'tables.split',
  'tables.charge',
  'kds.bar',
  'kds.kitchen',
  'kds.ready',
  'catalog.view',
  'catalog.edit',
  'catalog.availability',
  'web_orders.view',
  'web_orders.decide',
  'reports.daily',
  'reports.advanced',
  'reports.export',
  'expenses.create',
  'expenses.view',
  'settings.users',
  'settings.roles',
  'settings.cash_registers',
  'settings.business',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export interface PermissionGroupDefinition {
  group: string;
  items: ReadonlyArray<{ key: Permission; label: string }>;
}

export const PERMISSION_GROUPS: readonly PermissionGroupDefinition[] = [
  {
    group: 'Ventas',
    items: [
      { key: 'orders.create', label: 'Crear venta' },
      { key: 'orders.discount', label: 'Aplicar descuento' },
      { key: 'orders.void', label: 'Anular venta' },
      { key: 'orders.reprint', label: 'Reimprimir ticket' },
    ],
  },
  {
    group: 'Caja',
    items: [
      { key: 'cash.open', label: 'Abrir caja' },
      { key: 'cash.close', label: 'Cerrar caja' },
      { key: 'cash.view_expected', label: 'Ver monto esperado (arqueo no ciego)' },
      { key: 'cash.movements', label: 'Registrar ingreso o egreso' },
    ],
  },
  {
    group: 'Mesas (Premium)',
    items: [
      { key: 'tables.open', label: 'Abrir mesa' },
      { key: 'tables.move', label: 'Mover consumos' },
      { key: 'tables.split', label: 'Dividir cuenta' },
      { key: 'tables.charge', label: 'Cobrar mesa' },
    ],
  },
  {
    group: 'Comandas (Premium)',
    items: [
      { key: 'kds.bar', label: 'Ver comandas de barra' },
      { key: 'kds.kitchen', label: 'Ver comandas de cocina' },
      { key: 'kds.ready', label: 'Marcar comanda lista' },
    ],
  },
  {
    group: 'Catálogo',
    items: [
      { key: 'catalog.view', label: 'Ver productos' },
      { key: 'catalog.edit', label: 'Crear y editar productos' },
      { key: 'catalog.availability', label: 'Cambiar disponibilidad' },
    ],
  },
  {
    group: 'Pedidos web',
    items: [
      { key: 'web_orders.view', label: 'Ver pedidos entrantes' },
      { key: 'web_orders.decide', label: 'Aceptar o rechazar pedido' },
    ],
  },
  {
    group: 'Reportes',
    items: [
      { key: 'reports.daily', label: 'Ver reporte del día' },
      { key: 'reports.advanced', label: 'Ver reportes avanzados (Premium)' },
      { key: 'reports.export', label: 'Exportar' },
    ],
  },
  {
    group: 'Gastos (Premium)',
    items: [
      { key: 'expenses.create', label: 'Registrar gasto' },
      { key: 'expenses.view', label: 'Ver gastos' },
    ],
  },
  {
    group: 'Configuración',
    items: [
      { key: 'settings.users', label: 'Gestionar usuarios' },
      { key: 'settings.roles', label: 'Gestionar roles' },
      { key: 'settings.cash_registers', label: 'Gestionar cajas' },
      { key: 'settings.business', label: 'Configurar negocio' },
    ],
  },
];

export interface BaseRoleDefinition {
  name: string;
  isSystem: boolean;
  permissions: readonly Permission[];
}

export const BASE_ROLES: readonly BaseRoleDefinition[] = [
  {
    name: 'Administrador',
    isSystem: true,
    permissions: PERMISSIONS,
  },
  {
    name: 'Encargado',
    isSystem: false,
    permissions: [
      'orders.create',
      'orders.discount',
      'orders.void',
      'orders.reprint',
      'cash.open',
      'cash.close',
      'cash.view_expected',
      'cash.movements',
      'tables.open',
      'tables.move',
      'tables.split',
      'tables.charge',
      'kds.bar',
      'kds.kitchen',
      'kds.ready',
      'catalog.view',
      'catalog.edit',
      'catalog.availability',
      'web_orders.view',
      'web_orders.decide',
      'reports.daily',
      'reports.advanced',
      'reports.export',
      'expenses.create',
      'expenses.view',
    ],
  },
  {
    name: 'Cajero',
    isSystem: false,
    permissions: [
      'orders.create',
      'orders.void',
      'orders.reprint',
      'cash.open',
      'cash.close',
      'catalog.view',
      'web_orders.view',
      'web_orders.decide',
    ],
  },
  {
    name: 'Mozo',
    isSystem: false,
    permissions: [
      'orders.create',
      'tables.open',
      'tables.move',
      'tables.split',
      'catalog.view',
      'kds.ready',
    ],
  },
  {
    name: 'Barra',
    isSystem: false,
    permissions: ['kds.bar', 'kds.ready', 'catalog.view'],
  },
  {
    name: 'Cocina',
    isSystem: false,
    permissions: ['kds.kitchen', 'kds.ready', 'catalog.view'],
  },
];

/**
 * Who may operate Caja (the counter point of sale and the cash register picker): they sell
 * (`orders.create`) and manage a shift (`cash.open` or `cash.close`). A waiter holds `orders.create`
 * to load table items but no shift permission, so Caja stays out of their reach.
 */
export function canOperateCaja(has: (permission: Permission) => boolean): boolean {
  return has('orders.create') && (has('cash.open') || has('cash.close'));
}
