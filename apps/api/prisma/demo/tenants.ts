import { DEMO_CATEGORIES, DEMO_PRODUCTS, STANDARD_CATEGORIES, STANDARD_PRODUCTS, type DemoProduct } from './catalog.js';
import {
  DEMO_PROFILES,
  DEMO_REGISTERS,
  DEMO_TABLES,
  STANDARD_PROFILES,
  STANDARD_REGISTERS,
  type DemoProfile,
} from './people.js';

export type Prep = 'pending' | 'ready' | 'delivered';
export type TodayRow = [name: string, quantity: number, ageMin: number, prep: Prep];

export interface TodayOpenOrder {
  tableName?: string;
  accountName?: string;
  ageMin: number;
  rows: TodayRow[];
}

/** One demo business: its identity and the knobs the generator uses to shape its history. */
export interface DemoTenantConfig {
  slug: string;
  businessName: string;
  email: string;
  whatsappNumber: string;
  plan: 'standard' | 'premium';
  maxCashRegisters: number;
  loginPassword: string;
  categories: readonly string[];
  products: readonly DemoProduct[];
  profiles: readonly DemoProfile[];
  /** First register is the main one; a second (terrace) register is optional. */
  registers: readonly string[];
  tables: ReadonlyArray<{ name: string; area: string }>;
  /** Premium features: tables, split bills and the kitchen display lifecycle. */
  hasTables: boolean;
  hasSplits: boolean;
  /** Items follow the KDS lifecycle (pending, ready, delivered); otherwise they stay as the API writes them. */
  kds: boolean;
  /** Mercado Pago QR is only offered when the business has Mercado Pago linked. */
  mpQr: boolean;
  /** Salt for the per-day seeds; empty keeps the original bar-demo data. */
  seedSalt: string;
  /** Sales per past day [min, max] on busy (Fri/Sat) and normal days, and web orders per day. */
  volume: { busy: [number, number]; normal: [number, number]; web: [number, number] };
  /** Same, for the current day (scaled by how much of the day has elapsed). */
  todayVolume: { busy: [number, number]; normal: [number, number]; web: [number, number] };
  todayOpen: TodayOpenOrder[];
  todayPendingWeb: Array<{ ageMin: number; rows: TodayRow[] }>;
}

export const BAR_DEMO: DemoTenantConfig = {
  slug: 'bar-demo',
  businessName: 'Tano Bar Demo',
  email: 'demo@tano.local',
  whatsappNumber: '5493810000000',
  plan: 'premium',
  maxCashRegisters: 6,
  loginPassword: 'admin1234',
  categories: DEMO_CATEGORIES,
  products: DEMO_PRODUCTS,
  profiles: DEMO_PROFILES,
  registers: DEMO_REGISTERS,
  tables: DEMO_TABLES,
  hasTables: true,
  hasSplits: true,
  kds: true,
  mpQr: true,
  seedSalt: '',
  volume: { busy: [90, 160], normal: [40, 80], web: [5, 15] },
  todayVolume: { busy: [100, 150], normal: [50, 80], web: [5, 12] },
  todayOpen: [
    {
      tableName: 'Mesa 2',
      ageMin: 62,
      rows: [
        ['Pinta Lager', 2, 58, 'delivered'],
        ['Picada para 2', 1, 56, 'delivered'],
        ['Hamburguesa Clásica', 2, 14, 'pending'],
        ['Pinta IPA', 1, 12, 'ready'],
      ],
    },
    {
      tableName: 'Mesa 5',
      ageMin: 48,
      rows: [
        ['Fernet con Coca', 4, 44, 'delivered'],
        ['Provoleta', 1, 9, 'pending'],
        ['Gin Tonic', 2, 5, 'pending'],
      ],
    },
    {
      tableName: 'Mesa 7',
      ageMin: 75,
      rows: [
        ['Pizza Muzzarella', 1, 70, 'delivered'],
        ['Copa Malbec', 3, 68, 'delivered'],
        ['Aperol Spritz', 1, 3, 'pending'],
      ],
    },
    {
      tableName: 'Mesa 10',
      ageMin: 40,
      rows: [
        ['Pinta Honey', 2, 38, 'delivered'],
        ['Rabas', 1, 11, 'ready'],
        ['Mojito', 2, 8, 'pending'],
      ],
    },
    {
      accountName: 'Cumple de Caro',
      ageMin: 95,
      rows: [
        ['Jarra Lager 1 L', 3, 90, 'delivered'],
        ['Picada para 2', 2, 85, 'delivered'],
        ['Fernet con Coca', 6, 6, 'pending'],
        ['Empanadas x3', 2, 10, 'ready'],
      ],
    },
  ],
  todayPendingWeb: [
    { ageMin: 4, rows: [['Hamburguesa Bacon BBQ', 2, 4, 'pending'], ['Papas con cheddar y panceta', 1, 4, 'pending']] },
    { ageMin: 9, rows: [['Pizza Calabresa', 1, 9, 'pending'], ['Gaseosa 500 ml', 2, 9, 'pending']] },
  ],
};

export const STANDARD_DEMO: DemoTenantConfig = {
  slug: 'cerveceria-estandar',
  businessName: 'La Esquina Cervecería',
  email: 'estandar@tano.local',
  whatsappNumber: '5493810000001',
  plan: 'standard',
  maxCashRegisters: 2,
  loginPassword: 'admin1234',
  categories: STANDARD_CATEGORIES,
  products: STANDARD_PRODUCTS,
  profiles: STANDARD_PROFILES,
  registers: STANDARD_REGISTERS,
  tables: [],
  hasTables: false,
  hasSplits: false,
  kds: false,
  mpQr: false,
  seedSalt: 'estandar:',
  volume: { busy: [45, 80], normal: [20, 40], web: [3, 8] },
  todayVolume: { busy: [50, 75], normal: [25, 40], web: [3, 6] },
  todayOpen: [],
  todayPendingWeb: [
    { ageMin: 5, rows: [['Hamburguesa Doble', 2, 5, 'pending'], ['Papas fritas', 1, 5, 'pending']] },
    { ageMin: 11, rows: [['Pinta IPA', 3, 11, 'pending'], ['Bastones de muzzarella', 1, 11, 'pending']] },
  ],
};

export const DEMO_TENANTS: readonly DemoTenantConfig[] = [BAR_DEMO, STANDARD_DEMO];
