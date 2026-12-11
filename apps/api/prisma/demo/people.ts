export interface DemoProfile {
  key: 'admin' | 'manager' | 'cashier' | 'waiter' | 'bar' | 'kitchen';
  name: string;
  role: string;
  pin: string;
}

export const DEMO_PROFILES: readonly DemoProfile[] = [
  { key: 'admin', name: 'Lucía', role: 'Administrador', pin: '123456' },
  { key: 'manager', name: 'Martín', role: 'Encargado', pin: '222222' },
  { key: 'cashier', name: 'Sofi', role: 'Cajero', pin: '333333' },
  { key: 'waiter', name: 'Nico', role: 'Mozo', pin: '444444' },
  { key: 'bar', name: 'Juli', role: 'Barra', pin: '555555' },
  { key: 'kitchen', name: 'Rami', role: 'Cocina', pin: '666666' },
];

export const DEMO_REGISTERS = ['Barra Principal', 'Terraza'] as const;

export const DEMO_TABLES: ReadonlyArray<{ name: string; area: 'Salón' | 'Terraza' }> = [
  ...Array.from({ length: 8 }, (_, i) => ({ name: `Mesa ${i + 1}`, area: 'Salón' as const })),
  ...Array.from({ length: 4 }, (_, i) => ({ name: `Mesa ${i + 9}`, area: 'Terraza' as const })),
];

export const CUSTOMER_NAMES = [
  'Agustina Medina', 'Facundo Ríos', 'Camila Herrera', 'Joaquín Paz', 'Valentina Ruiz', 'Tomás Acosta',
  'Milagros Navarro', 'Santiago Luna', 'Florencia Cabrera', 'Bautista Molina', 'Lucía Benítez', 'Mateo Sosa',
  'Julieta Ibarra', 'Lautaro Figueroa', 'Rocío Domínguez', 'Ignacio Villalba', 'Candela Peralta', 'Franco Aguirre',
];

export const CUSTOMER_ADDRESSES = [
  'Av. Sarmiento 850', 'Muñecas 321', '25 de Mayo 1100', 'Av. Mate de Luna 2450', 'Laprida 780',
  'Av. Aconquija 1500', 'Crisóstomo Álvarez 640', 'Av. Belgrano 1320', 'Marcos Paz 410', 'Junín 905',
];

export const CUSTOMER_NOTES = [
  'Tocar timbre, depto 2B', 'Llamar al llegar', 'Sin picante, por favor', 'Cortar las pizzas en 12',
  'Paso a retirar en 30 minutos', 'Con cubiertos descartables', 'Bien cocida la hamburguesa',
];

export const ITEM_NOTES = [
  'Sin cebolla', 'Bien cocida', 'Sin hielo', 'Poco hielo', 'Sin sal', 'Con limón extra', 'Para compartir', 'Sin picante',
];

export const VOID_REASONS = ['Error de carga', 'El cliente se arrepintió', 'Producto equivocado', 'Cobro duplicado'];

export const REJECT_REASONS = ['Sin stock del producto', 'Fuera de la zona de entrega', 'Cocina saturada'];

export const MOVEMENT_OUT_REASONS: ReadonlyArray<{ reason: string; min: number; max: number }> = [
  { reason: 'Pago a proveedor de hielo', min: 12000, max: 25000 },
  { reason: 'Pago a proveedor de bebidas', min: 40000, max: 90000 },
  { reason: 'Retiro de efectivo a caja fuerte', min: 100000, max: 250000 },
  { reason: 'Compra de insumos de limpieza', min: 8000, max: 20000 },
];

export const MOVEMENT_IN_REASONS = ['Ingreso de cambio', 'Refuerzo de caja'];

export const STANDARD_PROFILES: readonly DemoProfile[] = [
  { key: 'admin', name: 'Paula', role: 'Administrador', pin: '123456' },
  { key: 'manager', name: 'Diego', role: 'Encargado', pin: '222222' },
  { key: 'cashier', name: 'Vale', role: 'Cajero', pin: '333333' },
];

export const STANDARD_REGISTERS = ['Caja Principal'] as const;
