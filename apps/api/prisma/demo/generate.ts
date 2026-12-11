import { addDays, businessDayOf, businessDayRange } from '../../src/domain/business-day.js';
import type { DemoProduct, Station } from './catalog.js';
import { createRng, hashSeed, type Rng } from './prng.js';
import {
  CUSTOMER_ADDRESSES,
  CUSTOMER_NAMES,
  CUSTOMER_NOTES,
  ITEM_NOTES,
  MOVEMENT_IN_REASONS,
  MOVEMENT_OUT_REASONS,
  REJECT_REASONS,
  VOID_REASONS,
  type DemoProfile,
} from './people.js';
import { BAR_DEMO, type DemoTenantConfig, type Prep, type TodayRow } from './tenants.js';

export type ProfileKey = DemoProfile['key'];
export type RegisterName = string;
export type Method = 'cash' | 'transfer' | 'card' | 'qr' | 'mp_qr';
export type ManualMethod = Exclude<Method, 'mp_qr'>;
export type { Prep };

export interface PlanItem {
  productIndex: number;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  note: string | null;
  station: Station;
  prepStatus: Prep;
  sentAt: Date;
  readyAt: Date | null;
  deliveredAt: Date | null;
}

export interface PlanSplit {
  partNumber: number;
  amount: number;
  method: ManualMethod;
  paidAt: Date;
}

export interface PlanOrder {
  createdAt: Date;
  channel: 'pos' | 'web';
  status: 'open' | 'pending' | 'paid' | 'cancelled';
  paymentMethod: Method;
  totalAmount: number;
  registerName: RegisterName | null;
  shiftKey: string | null;
  createdBy: ProfileKey | null;
  tableName: string | null;
  accountName: string | null;
  cancelledAt: Date | null;
  cancelledBy: ProfileKey | null;
  authorizedBy: ProfileKey | null;
  cancelReason: string | null;
  fulfillment: 'pickup' | 'delivery' | null;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  customerNote: string | null;
  items: PlanItem[];
  splits: PlanSplit[];
  /** Paid with Mercado Pago QR: needs an approved payment attempt. */
  approvedAt: Date | null;
}

export interface PlanShift {
  key: string;
  registerName: RegisterName;
  openedBy: ProfileKey;
  closedBy: ProfileKey | null;
  openedAt: Date;
  closedAt: Date | null;
  openingCash: number;
  /** Planned declared-minus-expected difference, applied when the shift is closed. */
  plannedDifference: number;
  notes: string | null;
}

export interface PlanMovement {
  shiftKey: string;
  createdBy: ProfileKey;
  authorizedBy: ProfileKey | null;
  type: 'in' | 'out';
  amount: number;
  reason: string;
  createdAt: Date;
}

export interface DemoPlan {
  today: string;
  shifts: PlanShift[];
  orders: PlanOrder[];
  movements: PlanMovement[];
}

const MIN = 60_000;
const PAYMENT_MIX: ReadonlyArray<[Method, number]> = [
  ['cash', 45],
  ['card', 20],
  ['transfer', 15],
  ['qr', 5],
  ['mp_qr', 15],
];
const DELIVERY_MIX: ReadonlyArray<[Method, number]> = [
  ['cash', 30],
  ['transfer', 35],
  ['mp_qr', 25],
  ['card', 10],
];
// Without Mercado Pago linked there is no mp_qr: the same mix minus that method.
const PAYMENT_MIX_NO_MP: ReadonlyArray<[Method, number]> = PAYMENT_MIX.filter(([m]) => m !== 'mp_qr');
const DELIVERY_MIX_NO_MP: ReadonlyArray<[Method, number]> = DELIVERY_MIX.filter(([m]) => m !== 'mp_qr');

function paymentMix(cfg: DemoTenantConfig) {
  return cfg.mpQr ? PAYMENT_MIX : PAYMENT_MIX_NO_MP;
}
function deliveryMix(cfg: DemoTenantConfig) {
  return cfg.mpQr ? DELIVERY_MIX : DELIVERY_MIX_NO_MP;
}
const MANUAL_MIX: ReadonlyArray<[ManualMethod, number]> = [
  ['cash', 45],
  ['card', 25],
  ['transfer', 20],
  ['qr', 10],
];

/** Sales intensity by Argentina clock hour: peaks 22:00 to 01:00. */
const HOUR_WEIGHT: Record<number, number> = {
  18: 0.2, 19: 0.5, 20: 0.9, 21: 1.5, 22: 2.3, 23: 2.7, 0: 2.7, 1: 2.1, 2: 1.1, 3: 0.4,
};
const MAX_HOUR_WEIGHT = 2.7;

/** Business day starts at 06:00, so minute `offset` falls on this clock hour. */
function weightAt(offsetMin: number): number {
  return HOUR_WEIGHT[(6 + Math.floor(offsetMin / 60)) % 24] ?? 0.05;
}

function curveMass(fromMin: number, toMin: number): number {
  let mass = 0;
  for (let m = Math.ceil(fromMin); m < toMin; m++) mass += weightAt(m);
  return mass;
}

/** Random minute offset inside [from, to) following the hour curve (rejection sampling). */
function sampleOffset(rng: Rng, from: number, to: number): number {
  for (let attempt = 0; attempt < 200; attempt++) {
    const offset = from + rng.next() * (to - from);
    if (rng.next() * MAX_HOUR_WEIGHT <= weightAt(offset)) return offset;
  }
  return from + rng.next() * (to - from);
}

function pickMethod<T extends Method>(rng: Rng, mix: ReadonlyArray<[T, number]>): T {
  return rng.weighted(mix, (entry) => entry[1])[0];
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/** Equal parts in cents, the last absorbing the remainder (same rule as table-splits.ts). */
export function splitAmounts(total: number, parts: number): number[] {
  const totalCents = Math.round(total * 100);
  const base = Math.floor(totalCents / parts);
  const amounts = Array.from({ length: parts }, () => base);
  amounts[parts - 1] = totalCents - base * (parts - 1);
  return amounts.map((cents) => cents / 100);
}

function sellableOf(cfg: DemoTenantConfig) {
  return cfg.products.map((p, i) => ({ p, i })).filter(({ p }) => p.isAvailable !== false);
}

function prepTimes(rng: Rng, station: Station, sentAt: Date, limit: Date | null): { readyAt: Date; deliveredAt: Date } {
  const cap = (d: Date) => (limit && d > limit ? limit : d);
  const readyAt = cap(new Date(sentAt.getTime() + (station === 'kitchen' ? rng.int(7, 18) : rng.int(1, 5)) * MIN));
  const deliveredAt = cap(new Date(readyAt.getTime() + rng.int(1, 4) * MIN));
  return { readyAt, deliveredAt };
}

function makeItem(
  cfg: DemoTenantConfig,
  rng: Rng,
  productIndex: number,
  quantity: number,
  sentAt: Date,
  limit: Date | null,
  note?: string | null,
): PlanItem {
  const product = cfg.products[productIndex]!;
  if (!cfg.kds) {
    // Without a kitchen display the API stores items as sent and never advances them.
    return {
      productIndex,
      name: product.name,
      unitPrice: product.price,
      quantity,
      subtotal: product.price * quantity,
      note: note ?? null,
      station: product.station,
      prepStatus: 'pending',
      sentAt,
      readyAt: null,
      deliveredAt: null,
    };
  }
  const { readyAt, deliveredAt } = prepTimes(rng, product.station, sentAt, limit);
  return {
    productIndex,
    name: product.name,
    unitPrice: product.price,
    quantity,
    subtotal: product.price * quantity,
    note: note ?? null,
    station: product.station,
    prepStatus: 'delivered',
    sentAt,
    readyAt,
    deliveredAt,
  };
}

/** Picks distinct sellable products, weighted by popularity (and optionally boosted per station). */
function pickProducts(cfg: DemoTenantConfig, rng: Rng, lines: number, boost?: (p: DemoProduct) => number): number[] {
  const sellable = sellableOf(cfg);
  const chosen: number[] = [];
  for (let n = 0; n < lines; n++) {
    const pool = sellable.filter(({ i }) => !chosen.includes(i));
    chosen.push(rng.weighted(pool, ({ p }) => p.weight * (boost ? boost(p) : 1)).i);
  }
  return chosen;
}

function blankOrder(createdAt: Date): PlanOrder {
  return {
    createdAt,
    channel: 'pos',
    status: 'paid',
    paymentMethod: 'cash',
    totalAmount: 0,
    registerName: null,
    shiftKey: null,
    createdBy: null,
    tableName: null,
    accountName: null,
    cancelledAt: null,
    cancelledBy: null,
    authorizedBy: null,
    cancelReason: null,
    fulfillment: null,
    customerName: null,
    customerPhone: null,
    deliveryAddress: null,
    customerNote: null,
    items: [],
    splits: [],
    approvedAt: null,
  };
}

function withTotal(order: PlanOrder): PlanOrder {
  order.totalAmount = order.items.reduce((sum, item) => sum + item.subtotal, 0);
  return order;
}

interface ShiftContext {
  cfg: DemoTenantConfig;
  shift: PlanShift;
  cashier: ProfileKey;
  manager: ProfileKey;
  dayStart: Date;
  /** Minute offsets (from the business day start) where sales may be placed. */
  from: number;
  to: number;
  lastEvent: Date;
  /** Longest delay, in minutes, between a sale and its void. */
  voidDelayMax: number;
}

function at(dayStart: Date, offsetMin: number): Date {
  return new Date(dayStart.getTime() + offsetMin * MIN);
}

function touch(ctx: ShiftContext, date: Date): void {
  if (date > ctx.lastEvent) ctx.lastEvent = date;
}

/** A counter sale or a table bill, paid at the register of the shift. */
function genSale(rng: Rng, ctx: ShiftContext): PlanOrder {
  const offset = sampleOffset(rng, ctx.from, ctx.to);
  const chargeAt = at(ctx.dayStart, offset);
  const isTable = ctx.cfg.hasTables && rng.chance(0.3);
  const order = blankOrder(chargeAt);
  order.registerName = ctx.shift.registerName;
  order.shiftKey = ctx.shift.key;
  order.createdBy = ctx.cashier;
  order.paymentMethod = pickMethod(rng, paymentMix(ctx.cfg));

  if (!isTable) {
    const lines = rng.weighted([1, 2, 3, 4], (n) => [40, 35, 18, 7][n - 1]!);
    order.items = pickProducts(ctx.cfg, rng, lines).map((index) =>
      makeItem(ctx.cfg, rng, index, rng.weighted([1, 2, 3], (n) => [65, 28, 7][n - 1]!), chargeAt, null, rng.chance(0.06) ? rng.pick(ITEM_NOTES) : null),
    );
    withTotal(order);
    touch(ctx, chargeAt);
    if (order.paymentMethod !== 'mp_qr' && rng.chance(0.017)) {
      order.status = 'cancelled';
      order.cancelledAt = new Date(chargeAt.getTime() + rng.int(2, ctx.voidDelayMax) * MIN);
      order.cancelledBy = ctx.cashier;
      order.authorizedBy = ctx.manager;
      order.cancelReason = rng.pick(VOID_REASONS);
      touch(ctx, order.cancelledAt);
    }
  } else {
    const terrace = ctx.shift.registerName === ctx.cfg.registers[1];
    const tables = ctx.cfg.tables.filter((t) => (t.area === 'Terraza') === terrace);
    order.tableName = rng.pick(tables).name;
    order.createdBy = 'waiter';
    const openOffset = Math.max((ctx.shift.openedAt.getTime() - ctx.dayStart.getTime()) / MIN + 2, offset - rng.int(25, 90));
    order.createdAt = at(ctx.dayStart, openOffset);
    const spanMin = (chargeAt.getTime() - order.createdAt.getTime()) / MIN;
    const lines = rng.int(3, 8);
    order.items = pickProducts(ctx.cfg, rng, lines).map((index) =>
      makeItem(
        ctx.cfg,
        rng,
        index,
        rng.weighted([1, 2, 3, 4], (n) => [45, 35, 14, 6][n - 1]!),
        new Date(order.createdAt.getTime() + rng.int(0, Math.max(0, Math.floor(spanMin * 0.6))) * MIN),
        chargeAt,
        rng.chance(0.08) ? rng.pick(ITEM_NOTES) : null,
      ),
    );
    withTotal(order);
    if (ctx.cfg.hasSplits && rng.chance(0.25)) {
      const parts = rng.int(2, 4);
      order.splits = splitAmounts(order.totalAmount, parts).map((amount, i) => ({
        partNumber: i + 1,
        amount,
        method: pickMethod(rng, MANUAL_MIX),
        paidAt: new Date(chargeAt.getTime() + (i * 2 + rng.int(0, 1)) * MIN),
      }));
      order.paymentMethod = order.splits[parts - 1]!.method;
      touch(ctx, order.splits[parts - 1]!.paidAt);
    } else {
      touch(ctx, chargeAt);
    }
  }
  if (order.paymentMethod === 'mp_qr' && order.status === 'paid') order.approvedAt = chargeAt;
  return order;
}

function genCustomer(rng: Rng, order: PlanOrder): void {
  const delivery = rng.chance(0.4);
  order.channel = 'web';
  order.fulfillment = delivery ? 'delivery' : 'pickup';
  order.customerName = rng.pick(CUSTOMER_NAMES);
  order.customerPhone = `381 ${rng.int(400, 699)}-${rng.int(1000, 9999)}`;
  order.deliveryAddress = delivery ? rng.pick(CUSTOMER_ADDRESSES) : null;
  order.customerNote = rng.chance(0.3) ? rng.pick(CUSTOMER_NOTES) : null;
}

function genWebItems(cfg: DemoTenantConfig, rng: Rng, order: PlanOrder, sentAt: Date, limit: Date | null): void {
  const kitchenLines = rng.int(1, 3);
  const indexes = pickProducts(cfg, rng, kitchenLines, (p) => (p.station === 'kitchen' ? 4 : 0.5));
  if (rng.chance(0.4)) {
    const drink = pickProducts(cfg, rng, 1, (p) => (p.station === 'bar' ? 3 : 0.01))[0]!;
    if (!indexes.includes(drink)) indexes.push(drink);
  }
  order.items = indexes.map((index) => makeItem(cfg, rng, index, rng.weighted([1, 2, 3], (n) => [60, 30, 10][n - 1]!), sentAt, limit));
  withTotal(order);
}

/** A web order decided by the cashier: mostly accepted and paid, some rejected. */
function genWebOrder(rng: Rng, ctx: ShiftContext, maxOffset: number): PlanOrder {
  const offset = sampleOffset(rng, ctx.from, maxOffset);
  const createdAt = at(ctx.dayStart, offset);
  const order = blankOrder(createdAt);
  genCustomer(rng, order);
  order.createdBy = null;
  const decidedAt = new Date(createdAt.getTime() + rng.int(2, 8) * MIN);

  if (rng.chance(0.1)) {
    genWebItems(ctx.cfg, rng, order, createdAt, null);
    order.items.forEach((item) => {
      item.prepStatus = 'pending';
      item.readyAt = null;
      item.deliveredAt = null;
    });
    order.status = 'cancelled';
    order.cancelledAt = decidedAt;
    order.cancelledBy = ctx.cashier;
    order.cancelReason = rng.pick(REJECT_REASONS);
    touch(ctx, decidedAt);
    return order;
  }

  const chargeAt = new Date(decidedAt.getTime() + rng.int(20, 55) * MIN);
  genWebItems(ctx.cfg, rng, order, decidedAt, chargeAt);
  order.registerName = ctx.shift.registerName;
  order.shiftKey = ctx.shift.key;
  order.createdBy = ctx.cashier;
  order.paymentMethod =
    order.fulfillment === 'delivery'
      ? pickMethod<Method>(rng, deliveryMix(ctx.cfg))
      : pickMethod(rng, paymentMix(ctx.cfg));
  if (order.paymentMethod === 'mp_qr') order.approvedAt = chargeAt;
  touch(ctx, chargeAt);
  return order;
}

function genMovements(rng: Rng, ctx: ShiftContext, openOff: number, closeOff: number): PlanMovement[] {
  const count = rng.weighted([0, 1, 2], (n) => [35, 40, 25][n]!);
  const movements: PlanMovement[] = [];
  for (let n = 0; n < count; n++) {
    const createdAt = at(ctx.dayStart, rng.int(openOff + 60, closeOff - 60));
    const isIn = rng.chance(0.2);
    if (isIn) {
      movements.push({
        shiftKey: ctx.shift.key,
        createdBy: ctx.manager,
        authorizedBy: null,
        type: 'in',
        amount: roundTo(rng.int(10000, 30000), 1000),
        reason: rng.pick(MOVEMENT_IN_REASONS),
        createdAt,
      });
    } else {
      const choice = rng.pick(MOVEMENT_OUT_REASONS);
      movements.push({
        shiftKey: ctx.shift.key,
        createdBy: ctx.manager,
        authorizedBy: 'admin',
        type: 'out',
        amount: roundTo(rng.int(choice.min, choice.max), 500),
        reason: choice.reason,
        createdAt,
      });
    }
    touch(ctx, createdAt);
  }
  return movements;
}

const DIFFERENCES = [-500, -300, -200, -100, 100, 200, 300];

function dayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function genPastDay(cfg: DemoTenantConfig, date: string, plan: DemoPlan): void {
  const rng = createRng(hashSeed(`${cfg.seedSalt}${date}`));
  const dayStart = businessDayRange(date).start;
  const dow = dayOfWeek(date);
  const busy = dow === 5 || dow === 6;
  const total = busy ? rng.int(...cfg.volume.busy) : rng.int(...cfg.volume.normal);
  const terraceOpen = cfg.registers.length > 1 && (dow === 4 || dow === 5 || dow === 6 || dow === 0);
  const terraceSales = terraceOpen ? Math.round(total * 0.35) : 0;

  const [mainName, terraceName] = cfg.registers as readonly [RegisterName, RegisterName?];
  const registers: Array<{ name: RegisterName; sales: number }> = [{ name: mainName, sales: total - terraceSales }];
  if (terraceOpen) registers.push({ name: terraceName!, sales: terraceSales });

  for (const { name, sales } of registers) {
    const openOff = 780 + rng.int(0, 60);
    const plannedCloseOff = 1200 + rng.int(0, 90);
    const main = name === mainName;
    const opener: ProfileKey = main && dow !== 0 ? 'cashier' : 'manager';
    const shift: PlanShift = {
      key: `${date}:${name}`,
      registerName: name,
      openedBy: opener,
      closedBy: opener,
      openedAt: at(dayStart, openOff),
      closedAt: null,
      openingCash: main ? 50000 : 30000,
      plannedDifference: rng.chance(0.25) ? rng.pick(DIFFERENCES) : 0,
      notes: null,
    };
    const ctx: ShiftContext = {
      cfg,
      shift,
      cashier: opener,
      manager: 'manager',
      dayStart,
      from: openOff + 10,
      to: plannedCloseOff - 45,
      lastEvent: shift.openedAt,
      voidDelayMax: 25,
    };
    for (let n = 0; n < sales; n++) plan.orders.push(genSale(rng, ctx));
    if (main) {
      const webCount = rng.int(...cfg.volume.web);
      for (let n = 0; n < webCount; n++) plan.orders.push(genWebOrder(rng, ctx, plannedCloseOff - 90));
    }
    plan.movements.push(...genMovements(rng, ctx, openOff, plannedCloseOff));
    shift.closedAt = new Date(Math.max(at(dayStart, plannedCloseOff).getTime(), ctx.lastEvent.getTime() + 10 * MIN));
    if (shift.plannedDifference !== 0) {
      shift.notes = shift.plannedDifference < 0 ? 'Faltante de caja al cierre' : 'Sobrante de caja al cierre';
    }
    plan.shifts.push(shift);
  }
}

function orderItems(cfg: DemoTenantConfig, rng: Rng, rows: TodayRow[], now: Date, floor: Date): PlanItem[] {
  return rows.map(([name, quantity, ageMin, prep]) => {
    const index = cfg.products.findIndex((p) => p.name === name);
    if (index < 0) throw new Error(`Unknown demo product: ${name}`);
    const sentAt = new Date(Math.max(floor.getTime(), now.getTime() - ageMin * MIN));
    const item = makeItem(cfg, rng, index, quantity, sentAt, new Date(now.getTime() - MIN));
    if (!cfg.kds) return item;
    item.prepStatus = prep;
    if (prep === 'pending') {
      item.readyAt = null;
      item.deliveredAt = null;
    } else if (prep === 'ready') {
      item.deliveredAt = null;
    }
    return item;
  });
}

function genToday(cfg: DemoTenantConfig, date: string, now: Date, plan: DemoPlan): void {
  const rng = createRng(hashSeed(`${cfg.seedSalt}${date}:today`));
  const dayStart = businessDayRange(date).start;
  const nowOff = (now.getTime() - dayStart.getTime()) / MIN;
  const dow = dayOfWeek(date);
  const openOff = nowOff >= 840 ? 810 : Math.max(0, Math.min(Math.max(15, nowOff - 180), nowOff - 20));
  const shift: PlanShift = {
    key: `${date}:${cfg.registers[0]}`,
    registerName: cfg.registers[0]!,
    openedBy: 'cashier',
    closedBy: null,
    openedAt: at(dayStart, openOff),
    closedAt: null,
    openingCash: 50000,
    plannedDifference: 0,
    notes: null,
  };
  const ctx: ShiftContext = {
    cfg,
    shift,
    cashier: 'cashier',
    manager: 'manager',
    dayStart,
    from: openOff + 5,
    to: nowOff - 8,
    lastEvent: shift.openedAt,
    voidDelayMax: 7,
  };
  plan.shifts.push(shift);

  if (ctx.to - ctx.from >= 10) {
    const base = dow === 5 || dow === 6 ? rng.int(...cfg.todayVolume.busy) : rng.int(...cfg.todayVolume.normal);
    const share = curveMass(ctx.from, ctx.to) / curveMass(780, 1260);
    const sales = Math.max(6, Math.round(base * share));
    for (let n = 0; n < sales; n++) plan.orders.push(genSale(rng, ctx));
    const webDone = ctx.to - ctx.from >= 90 ? Math.max(1, Math.round(rng.int(...cfg.todayVolume.web) * share)) : 0;
    for (let n = 0; n < webDone; n++) plan.orders.push(genWebOrder(rng, ctx, ctx.to - 70));
  }

  // Open tables, named accounts and the comandas still in the kitchen and the bar (Premium only).
  const floor = new Date(shift.openedAt.getTime() + MIN);
  for (const open of cfg.todayOpen) {
    const order = blankOrder(new Date(Math.max(floor.getTime(), now.getTime() - open.ageMin * MIN)));
    order.status = 'open';
    order.createdBy = 'waiter';
    order.tableName = open.tableName ?? null;
    order.accountName = open.accountName ?? null;
    order.items = orderItems(cfg, rng, open.rows, now, order.createdAt);
    plan.orders.push(withTotal(order));
  }

  // Web orders waiting in the inbox.
  for (const { ageMin, rows } of cfg.todayPendingWeb) {
    const order = blankOrder(new Date(Math.max(floor.getTime(), now.getTime() - ageMin * MIN)));
    genCustomer(rng, order);
    order.status = 'pending';
    order.items = orderItems(cfg, rng, rows, now, order.createdAt);
    plan.orders.push(withTotal(order));
  }
}

/** Builds the whole demo history (past business days and the current one) without touching the database. */
export function buildDemoPlan(now: Date, days = 14, cfg: DemoTenantConfig = BAR_DEMO): DemoPlan {
  const today = businessDayOf(now);
  const plan: DemoPlan = { today, shifts: [], orders: [], movements: [] };
  for (let back = days; back >= 1; back--) genPastDay(cfg, addDays(today, -back), plan);
  genToday(cfg, today, now, plan);
  return plan;
}
