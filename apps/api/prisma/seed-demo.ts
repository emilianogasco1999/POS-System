import { nextShiftNumber } from '../src/application/cash-shift-number.js';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { PrismaClient, type Prisma } from '@prisma/client';
import { ensureBaseRolesForTenant } from '../src/application/roles/seed-base-roles.js';
import { computeCashDifference, computeExpectedCash } from '../src/domain/cash-shift.js';
import { buildDemoPlan, type DemoPlan, type PlanShift, type ProfileKey } from './demo/generate.js';
import { DEMO_TENANTS, type DemoTenantConfig } from './demo/tenants.js';

const CHUNK = 1000;

export interface SeedDemoOptions {
  /** Reference instant ("today" is its business day). Defaults to the current time. */
  now?: Date;
  /** Past business days to generate. */
  days?: number;
  /** bcrypt cost for the demo password and PINs; tests lower it. */
  bcryptRounds?: number;
}

export interface TenantSeedResult {
  tenantId: number;
  today: string;
  orders: number;
  shifts: number;
  products: number;
  payments: number;
}

/** The Premium bar (`bar-demo`) stays at the top level; the Standard business is under `standard`. */
export interface SeedDemoResult extends TenantSeedResult {
  standard: TenantSeedResult;
}

async function createInChunks<T>(rows: T[], create: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) await create(rows.slice(i, i + CHUNK));
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Cash a shift should hold: opening + cash sales + cash parts + movements in - movements out. */
function expectedCashOf(plan: DemoPlan, shift: PlanShift): number {
  let paidCashSales = 0;
  for (const order of plan.orders) {
    if (order.shiftKey !== shift.key || order.status !== 'paid') continue;
    if (order.splits.length > 0) {
      paidCashSales += order.splits.filter((s) => s.method === 'cash').reduce((sum, s) => sum + s.amount, 0);
    } else if (order.paymentMethod === 'cash') {
      paidCashSales += order.totalAmount;
    }
  }
  const movements = plan.movements.filter((m) => m.shiftKey === shift.key);
  const sum = (type: 'in' | 'out') => movements.filter((m) => m.type === type).reduce((acc, m) => acc + m.amount, 0);
  // Split parts carry cents, so round away floating-point noise before storing the amount.
  return roundCents(
    computeExpectedCash({
      openingCash: shift.openingCash,
      paidCashSales,
      movementsIn: sum('in'),
      movementsOut: sum('out'),
    }),
  );
}

/**
 * Rebuilds the demo businesses (Premium `bar-demo` and Standard `cerveceria-estandar`): deletes only
 * their catalog and transactional data and regenerates it deterministically (14 business days plus
 * the current one). Other tenants are never touched, nor are the tenant rows' login and Mercado Pago link.
 */
export async function seedDemo(prisma: PrismaClient, options: SeedDemoOptions = {}): Promise<SeedDemoResult> {
  const now = options.now ?? new Date();
  const rounds = options.bcryptRounds ?? 10;
  const results: TenantSeedResult[] = [];
  for (const config of DEMO_TENANTS) results.push(await seedTenant(prisma, config, now, options.days ?? 14, rounds));
  return { ...results[0]!, standard: results[1]! };
}

async function seedTenant(
  prisma: PrismaClient,
  config: DemoTenantConfig,
  now: Date,
  days: number,
  rounds: number,
): Promise<TenantSeedResult> {
  const plan = buildDemoPlan(now, days, config);
  const passwordHash = await bcrypt.hash(config.loginPassword, rounds);
  const pinHashes = new Map<ProfileKey, string>();
  for (const profile of config.profiles) pinHashes.set(profile.key, await bcrypt.hash(profile.pin, rounds));

  return prisma.$transaction(
    async (tx) => {
      const tenant = await tx.tenant.upsert({
        where: { email: config.email },
        update: {
          slug: config.slug,
          plan: config.plan,
          subscriptionStatus: 'active',
          whatsappNumber: config.whatsappNumber,
        },
        create: {
          businessName: config.businessName,
          email: config.email,
          slug: config.slug,
          whatsappNumber: config.whatsappNumber,
          passwordHash,
          subscriptionStatus: 'active',
          maxCashRegisters: config.maxCashRegisters,
          plan: config.plan,
        },
      });
      const tenantId = tenant.id;
      const roles = await ensureBaseRolesForTenant(tx, tenantId);

      // Wipe in foreign-key-safe order, only for this tenant.
      await tx.payment.deleteMany({ where: { tenantId } });
      await tx.orderSplit.deleteMany({ where: { tenantId } });
      await tx.orderItem.deleteMany({ where: { tenantId } });
      await tx.order.deleteMany({ where: { tenantId } });
      await tx.cashMovement.deleteMany({ where: { tenantId } });
      await tx.cashShift.deleteMany({ where: { tenantId } });
      await tx.table.deleteMany({ where: { tenantId } });
      await tx.product.deleteMany({ where: { tenantId } });
      await tx.category.deleteMany({ where: { tenantId } });

      // Profiles: reuse existing rows (keeps open sessions) and drop the leftovers.
      const existingProfiles = await tx.profile.findMany({ where: { tenantId } });
      const claimed = new Set<number>();
      const profileIds = new Map<ProfileKey, number>();
      for (const demo of config.profiles) {
        const roleId = roles[demo.role]!.id;
        const reusable =
          existingProfiles.find((p) => p.name === demo.name && !claimed.has(p.id)) ??
          existingProfiles.find((p) => p.roleId === roleId && !claimed.has(p.id));
        const data = {
          name: demo.name,
          roleId,
          pinHash: pinHashes.get(demo.key)!,
          isActive: true,
          failedPinAttempts: 0,
          lockedUntil: null,
        };
        const row = reusable
          ? await tx.profile.update({ where: { id: reusable.id }, data })
          : await tx.profile.create({ data: { ...data, tenantId } });
        claimed.add(row.id);
        profileIds.set(demo.key, row.id);
      }
      await tx.profile.deleteMany({ where: { tenantId, id: { notIn: [...claimed] } } });

      // Cash registers: keep rows with the demo names (and their Mercado Pago POS), drop the rest.
      const registerIds = new Map<string, number>();
      for (const name of config.registers) {
        const row = await tx.cashRegister.upsert({
          where: { tenantId_name: { tenantId, name } },
          update: { isActive: true },
          create: { tenantId, name, isActive: true },
        });
        registerIds.set(name, row.id);
      }
      await tx.cashRegister.deleteMany({ where: { tenantId, name: { notIn: [...config.registers] } } });

      await tx.table.createMany({
        data: config.tables.map((t, i) => ({ tenantId, name: t.name, area: t.area, sortOrder: i + 1 })),
      });
      const tableIds = new Map((await tx.table.findMany({ where: { tenantId } })).map((t) => [t.name, t.id]));

      await tx.category.createMany({ data: config.categories.map((name, i) => ({ tenantId, name, sortOrder: i })) });
      const categoryIds = new Map((await tx.category.findMany({ where: { tenantId } })).map((c) => [c.name, c.id]));
      await tx.product.createMany({
        data: config.products.map((p) => ({
          tenantId,
          categoryId: categoryIds.get(p.category)!,
          name: p.name,
          description: p.description,
          price: p.price,
          station: p.station,
          isAvailable: p.isAvailable !== false,
        })),
      });
      const productIds = new Map((await tx.product.findMany({ where: { tenantId } })).map((p) => [p.name, p.id]));

      // Shifts (closed ones carry their blind-count result).
      const shiftIds = new Map<string, number>();
      for (const shift of plan.shifts) {
        const closed = shift.closedAt !== null;
        const expected = closed ? expectedCashOf(plan, shift) : null;
        const declared = expected === null ? null : roundCents(expected + shift.plannedDifference);
        const row = await tx.cashShift.create({
          data: {
            tenantId,
            shiftNumber: await nextShiftNumber(tx, tenantId),
            cashRegisterId: registerIds.get(shift.registerName)!,
            openedById: profileIds.get(shift.openedBy)!,
            closedById: shift.closedBy && closed ? profileIds.get(shift.closedBy)! : null,
            openingCash: shift.openingCash,
            expectedCash: expected,
            declaredCash: declared,
            cashDifference:
              expected === null || declared === null ? null : roundCents(computeCashDifference(declared, expected)),
            status: closed ? 'closed' : 'open',
            notes: shift.notes,
            openedAt: shift.openedAt,
            closedAt: shift.closedAt,
          },
        });
        shiftIds.set(shift.key, row.id);
      }

      // Orders: ticket numbers follow creation time.
      const sorted = plan.orders.map((order, index) => ({ order, index })).sort(
        (a, b) => a.order.createdAt.getTime() - b.order.createdAt.getTime() || a.index - b.index,
      );
      const orderRows: Prisma.OrderCreateManyInput[] = sorted.map(({ order }, i) => ({
        tenantId,
        cashRegisterId: order.registerName ? registerIds.get(order.registerName)! : null,
        cashShiftId: order.shiftKey ? shiftIds.get(order.shiftKey)! : null,
        createdById: order.createdBy ? profileIds.get(order.createdBy)! : null,
        ticketNumber: i + 1,
        paymentMethod: order.paymentMethod,
        totalAmount: order.totalAmount,
        status: order.status,
        cancelledAt: order.cancelledAt,
        cancelledById: order.cancelledBy ? profileIds.get(order.cancelledBy)! : null,
        authorizedById: order.authorizedBy ? profileIds.get(order.authorizedBy)! : null,
        cancelReason: order.cancelReason,
        channel: order.channel,
        fulfillment: order.fulfillment,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        deliveryAddress: order.deliveryAddress,
        customerNote: order.customerNote,
        tableId: order.tableName ? tableIds.get(order.tableName)! : null,
        accountName: order.accountName,
        createdAt: order.createdAt,
      }));
      await createInChunks(orderRows, (data) => tx.order.createMany({ data }));
      const orderIds = new Map(
        (await tx.order.findMany({ where: { tenantId }, select: { id: true, ticketNumber: true } })).map((o) => [
          o.ticketNumber,
          o.id,
        ]),
      );

      const items: Prisma.OrderItemCreateManyInput[] = [];
      const splits: Prisma.OrderSplitCreateManyInput[] = [];
      const payments: Prisma.PaymentCreateManyInput[] = [];
      sorted.forEach(({ order }, i) => {
        const ticket = i + 1;
        const orderId = orderIds.get(ticket)!;
        for (const item of order.items) {
          items.push({
            tenantId,
            orderId,
            productId: productIds.get(item.name)!,
            productNameSnapshot: item.name,
            unitPrice: item.unitPrice,
            quantity: item.quantity,
            subtotal: item.subtotal,
            note: item.note,
            station: item.station,
            prepStatus: item.prepStatus,
            sentAt: item.sentAt,
            readyAt: item.readyAt,
            deliveredAt: item.deliveredAt,
          });
        }
        for (const part of order.splits) {
          splits.push({
            tenantId,
            orderId,
            partNumber: part.partNumber,
            amount: part.amount,
            status: 'paid',
            paymentMethod: part.method,
            paidAt: part.paidAt,
            cashShiftId: shiftIds.get(order.shiftKey!)!,
            paidById: profileIds.get(order.createdBy === 'waiter' ? 'manager' : order.createdBy!)!,
          });
        }
        if (order.approvedAt) {
          const mpOrderId = `ORDDEMO${String(ticket).padStart(10, '0')}`;
          payments.push({
            tenantId,
            orderId,
            method: 'mp_qr',
            status: 'approved',
            amount: order.totalAmount,
            mpOrderId,
            idempotencyKey: `demo-${tenantId}-${ticket}`,
            qrData: `demo-qr-${mpOrderId}`,
            expiresAt: new Date(order.approvedAt.getTime() + 8 * 60_000),
            approvedAt: order.approvedAt,
            mpPaymentId: `PAYDEMO${String(ticket).padStart(10, '0')}`,
            needsReview: false,
            createdAt: new Date(order.approvedAt.getTime() - 2 * 60_000),
            updatedAt: order.approvedAt,
          });
        }
      });
      await createInChunks(items, (data) => tx.orderItem.createMany({ data }));
      await createInChunks(splits, (data) => tx.orderSplit.createMany({ data }));
      await createInChunks(payments, (data) => tx.payment.createMany({ data }));
      await tx.cashMovement.createMany({
        data: plan.movements.map((m) => ({
          tenantId,
          cashShiftId: shiftIds.get(m.shiftKey)!,
          createdById: profileIds.get(m.createdBy)!,
          authorizedById: m.authorizedBy ? profileIds.get(m.authorizedBy)! : null,
          type: m.type,
          amount: m.amount,
          reason: m.reason,
          createdAt: m.createdAt,
        })),
      });

      return {
        tenantId,
        today: plan.today,
        orders: orderRows.length,
        shifts: plan.shifts.length,
        products: config.products.length,
        payments: payments.length,
      };
    },
    { timeout: 120_000, maxWait: 15_000 },
  );
}

async function main(): Promise<void> {
  dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
  dotenv.config({ override: true });
  const prisma = new PrismaClient();
  const started = Date.now();
  try {
    const result = await seedDemo(prisma);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const line = (label: string, r: TenantSeedResult) =>
      `${label}: tenant #${r.tenantId}, ${r.orders} orders, ${r.shifts} shifts, ` +
      `${r.payments} Mercado Pago payments, ${r.products} products`;
    console.log(`Demo data ready (business day ${result.today}) in ${seconds}s.`);
    console.log(`  ${line('bar-demo (Premium)', result)}`);
    console.log(`  ${line('cerveceria-estandar (Standard)', result.standard)}`);
    console.log('bar-demo: demo@tano.local / admin1234 · PINs: Lucía 123456, Martín 222222, Sofi 333333, Nico 444444, Juli 555555, Rami 666666');
    console.log('cerveceria-estandar: estandar@tano.local / admin1234 · PINs: Paula 123456, Diego 222222, Vale 333333');
  } finally {
    await prisma.$disconnect();
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  main().catch((err) => {
    console.error('Demo seed failed:', err);
    process.exit(1);
  });
}

