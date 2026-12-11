export type Station = 'bar' | 'kitchen';

export interface DemoProduct {
  category: string;
  name: string;
  description: string;
  /** ARS, Dec 2026. */
  price: number;
  station: Station;
  /** Relative popularity when generating sales. */
  weight: number;
  /** Paused products are not sold in the history (they were "sin stock"). */
  isAvailable?: boolean;
}

export const DEMO_CATEGORIES = [
  'Cervezas',
  'Tragos',
  'Vinos',
  'Sin alcohol',
  'Picadas',
  'Hamburguesas',
  'Pizzas',
] as const;

export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  { category: 'Cervezas', name: 'Pinta Lager', description: 'Cerveza tirada rubia, 500 ml', price: 6500, station: 'bar', weight: 10 },
  { category: 'Cervezas', name: 'Pinta IPA', description: 'Cerveza artesanal tirada, 500 ml', price: 7500, station: 'bar', weight: 8 },
  { category: 'Cervezas', name: 'Pinta Honey', description: 'Cerveza tirada con miel, 500 ml', price: 7000, station: 'bar', weight: 5 },
  { category: 'Cervezas', name: 'Pinta Stout', description: 'Cerveza negra tirada, 500 ml', price: 7800, station: 'bar', weight: 3 },
  { category: 'Cervezas', name: 'Porrón Quilmes', description: 'Botella de 340 ml bien fría', price: 4800, station: 'bar', weight: 4 },
  { category: 'Cervezas', name: 'Jarra Lager 1 L', description: 'Jarra de litro para compartir', price: 12500, station: 'bar', weight: 4 },
  { category: 'Tragos', name: 'Fernet con Coca', description: 'Fernet Branca, Coca-Cola y hielo', price: 9500, station: 'bar', weight: 12 },
  { category: 'Tragos', name: 'Gin Tonic', description: 'Gin, tónica, pepino y limón', price: 10500, station: 'bar', weight: 7 },
  { category: 'Tragos', name: 'Aperol Spritz', description: 'Aperol, espumante, soda y naranja', price: 11000, station: 'bar', weight: 6 },
  { category: 'Tragos', name: 'Negroni', description: 'Gin, Campari y vermut rosso', price: 11500, station: 'bar', weight: 3 },
  { category: 'Tragos', name: 'Mojito', description: 'Ron blanco, menta, lima y soda', price: 10000, station: 'bar', weight: 5 },
  { category: 'Tragos', name: 'Campari con Naranja', description: 'Campari y jugo de naranja natural', price: 9000, station: 'bar', weight: 4 },
  { category: 'Tragos', name: 'Margarita', description: 'Tequila, triple sec y limón, borde de sal', price: 11000, station: 'bar', weight: 3 },
  { category: 'Tragos', name: 'Caipirinha', description: 'Cachaça, lima y azúcar', price: 9800, station: 'bar', weight: 3 },
  { category: 'Tragos', name: 'Whisky Sour', description: 'Whisky, limón, azúcar y clara', price: 11800, station: 'bar', weight: 2 },
  { category: 'Vinos', name: 'Copa Malbec', description: 'Malbec de Valle de Uco', price: 6500, station: 'bar', weight: 5 },
  { category: 'Vinos', name: 'Copa Torrontés', description: 'Torrontés salteño, bien frío', price: 6000, station: 'bar', weight: 3 },
  { category: 'Vinos', name: 'Botella Malbec', description: 'Malbec reserva, 750 ml', price: 28000, station: 'bar', weight: 2 },
  { category: 'Vinos', name: 'Botella Cabernet Sauvignon', description: 'Cabernet de Mendoza, 750 ml', price: 26000, station: 'bar', weight: 1, isAvailable: false },
  { category: 'Sin alcohol', name: 'Gaseosa 500 ml', description: 'Línea Coca-Cola: Coca, Sprite o Fanta', price: 3800, station: 'bar', weight: 6 },
  { category: 'Sin alcohol', name: 'Agua mineral 500 ml', description: 'Con o sin gas', price: 3000, station: 'bar', weight: 4 },
  { category: 'Sin alcohol', name: 'Limonada con menta', description: 'Limonada exprimida con menta y jengibre', price: 5200, station: 'bar', weight: 4 },
  { category: 'Sin alcohol', name: 'Jugo de naranja exprimido', description: 'Naranja natural, 400 ml', price: 5000, station: 'bar', weight: 2 },
  { category: 'Sin alcohol', name: 'Speed', description: 'Bebida energizante, lata de 250 ml', price: 4800, station: 'bar', weight: 2 },
  { category: 'Picadas', name: 'Picada para 2', description: 'Fiambres, quesos, aceitunas, bastones de pollo y pan', price: 26000, station: 'kitchen', weight: 5 },
  { category: 'Picadas', name: 'Provoleta', description: 'Provolone a la parrilla con orégano y tomate', price: 11500, station: 'kitchen', weight: 5 },
  { category: 'Picadas', name: 'Rabas', description: 'Rabas con salsa tártara y limón', price: 18500, station: 'kitchen', weight: 3 },
  { category: 'Picadas', name: 'Papas con cheddar y panceta', description: 'Papas fritas, cheddar fundido y panceta crocante', price: 12500, station: 'kitchen', weight: 7 },
  { category: 'Picadas', name: 'Empanadas x3', description: 'Carne cortada a cuchillo, al horno', price: 9500, station: 'kitchen', weight: 5 },
  { category: 'Hamburguesas', name: 'Hamburguesa Clásica', description: 'Medallón de 180 g, cheddar, lechuga, tomate y papas', price: 13500, station: 'kitchen', weight: 8 },
  { category: 'Hamburguesas', name: 'Hamburguesa Doble Cheddar', description: 'Doble medallón, doble cheddar, cebolla caramelizada y papas', price: 15500, station: 'kitchen', weight: 6 },
  { category: 'Hamburguesas', name: 'Hamburguesa Bacon BBQ', description: 'Medallón, panceta, aros de cebolla y salsa barbacoa, con papas', price: 16000, station: 'kitchen', weight: 5 },
  { category: 'Hamburguesas', name: 'Hamburguesa Criolla', description: 'Medallón, huevo, jamón, provolone y chimichurri, con papas', price: 14800, station: 'kitchen', weight: 3 },
  { category: 'Hamburguesas', name: 'Hamburguesa Veggie', description: 'Medallón de lentejas, rúcula y mayonesa de ajo, con papas', price: 13200, station: 'kitchen', weight: 2 },
  { category: 'Pizzas', name: 'Pizza Muzzarella', description: 'Muzzarella y aceitunas, 8 porciones', price: 14000, station: 'kitchen', weight: 5 },
  { category: 'Pizzas', name: 'Pizza Napolitana', description: 'Muzzarella, tomate, ajo y albahaca', price: 15500, station: 'kitchen', weight: 3 },
  { category: 'Pizzas', name: 'Pizza Fugazzeta', description: 'Cebolla, muzzarella y orégano', price: 15800, station: 'kitchen', weight: 2, isAvailable: false },
  { category: 'Pizzas', name: 'Pizza Calabresa', description: 'Muzzarella, longaniza calabresa y morrón', price: 16500, station: 'kitchen', weight: 3 },
];

export const STANDARD_CATEGORIES = ['Cervezas', 'Sin alcohol', 'Para picar', 'Hamburguesas', 'Sándwiches'] as const;

export const STANDARD_PRODUCTS: readonly DemoProduct[] = [
  { category: 'Cervezas', name: 'Pinta Rubia', description: 'Cerveza tirada rubia, 500 ml', price: 5800, station: 'bar', weight: 12 },
  { category: 'Cervezas', name: 'Pinta Roja', description: 'Cerveza tirada roja, 500 ml', price: 6200, station: 'bar', weight: 7 },
  { category: 'Cervezas', name: 'Pinta IPA', description: 'Cerveza artesanal tirada, 500 ml', price: 6800, station: 'bar', weight: 8 },
  { category: 'Cervezas', name: 'Pinta Negra', description: 'Cerveza stout tirada, 500 ml', price: 6900, station: 'bar', weight: 3 },
  { category: 'Cervezas', name: 'Porrón Quilmes', description: 'Botella de 340 ml bien fría', price: 4200, station: 'bar', weight: 5 },
  { category: 'Cervezas', name: 'Porrón Andes', description: 'Botella de 340 ml bien fría', price: 4400, station: 'bar', weight: 4 },
  { category: 'Cervezas', name: 'Jarra 1 L', description: 'Jarra de litro para compartir', price: 11000, station: 'bar', weight: 5 },
  { category: 'Cervezas', name: 'Torre 3 L', description: 'Torre de cerveza rubia para la mesa', price: 31000, station: 'bar', weight: 2 },
  { category: 'Sin alcohol', name: 'Gaseosa 500 ml', description: 'Coca-Cola, Sprite o Fanta', price: 3500, station: 'bar', weight: 6 },
  { category: 'Sin alcohol', name: 'Agua mineral 500 ml', description: 'Con o sin gas', price: 2800, station: 'bar', weight: 4 },
  { category: 'Sin alcohol', name: 'Limonada', description: 'Limonada exprimida con menta', price: 4800, station: 'bar', weight: 3 },
  { category: 'Para picar', name: 'Papas fritas', description: 'Porción de papas fritas con mayonesa', price: 8500, station: 'kitchen', weight: 8 },
  { category: 'Para picar', name: 'Papas con cheddar y panceta', description: 'Papas fritas, cheddar fundido y panceta', price: 11500, station: 'kitchen', weight: 7 },
  { category: 'Para picar', name: 'Provoleta', description: 'Provolone a la parrilla con orégano', price: 10500, station: 'kitchen', weight: 4 },
  { category: 'Para picar', name: 'Rabas', description: 'Rabas con salsa tártara y limón', price: 16500, station: 'kitchen', weight: 3 },
  { category: 'Para picar', name: 'Bastones de muzzarella', description: 'Seis bastones con salsa de tomate', price: 9800, station: 'kitchen', weight: 4 },
  { category: 'Para picar', name: 'Empanadas x3', description: 'Carne cortada a cuchillo, al horno', price: 8800, station: 'kitchen', weight: 4 },
  { category: 'Para picar', name: 'Tabla de fiambres', description: 'Jamón crudo, salame, quesos y aceitunas', price: 22000, station: 'kitchen', weight: 3, isAvailable: false },
  { category: 'Hamburguesas', name: 'Hamburguesa Clásica', description: 'Medallón de 180 g, cheddar, lechuga, tomate y papas', price: 12500, station: 'kitchen', weight: 9 },
  { category: 'Hamburguesas', name: 'Hamburguesa Doble', description: 'Doble medallón, doble cheddar y papas', price: 14500, station: 'kitchen', weight: 6 },
  { category: 'Hamburguesas', name: 'Hamburguesa Bacon', description: 'Medallón, panceta, cebolla crispy y papas', price: 14800, station: 'kitchen', weight: 5 },
  { category: 'Hamburguesas', name: 'Hamburguesa Veggie', description: 'Medallón de lentejas, rúcula y mayonesa de ajo, con papas', price: 12200, station: 'kitchen', weight: 2 },
  { category: 'Sándwiches', name: 'Lomito completo', description: 'Lomo, jamón, queso, huevo, lechuga y tomate, con papas', price: 15500, station: 'kitchen', weight: 5 },
  { category: 'Sándwiches', name: 'Sándwich de milanesa', description: 'Milanesa de ternera, lechuga, tomate y mayonesa, con papas', price: 13800, station: 'kitchen', weight: 4 },
  { category: 'Sándwiches', name: 'Choripán', description: 'Chorizo a la parrilla con chimichurri', price: 7800, station: 'kitchen', weight: 4 },
];
