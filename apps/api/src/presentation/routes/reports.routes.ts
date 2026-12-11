import { Router, type Router as ExpressRouter } from 'express';
import { buildDailyReport } from '../../domain/daily-report.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';

export const reportsRouter: ExpressRouter = Router();

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

reportsRouter.get('/daily', requirePermission('reports.daily'), async (req, res) => {
  const rawTz = req.query.tzOffsetMinutes;
  const tzOffsetMinutes =
    typeof rawTz === 'string' && /^-?\d+$/.test(rawTz) ? Number.parseInt(rawTz, 10) : 0;

  const rawDate =
    typeof req.query.date === 'string' && req.query.date.trim()
      ? req.query.date.trim()
      : new Date(Date.now() - tzOffsetMinutes * 60_000).toISOString().slice(0, 10);

  const match = DATE_RE.exec(rawDate);
  if (!match) {
    throw new AppError(400, 'Invalid date format. Expected YYYY-MM-DD');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() !== month - 1 ||
    utcCheck.getUTCDate() !== day
  ) {
    throw new AppError(400, 'Invalid calendar date');
  }
  const startMs = utcCheck.getTime() + tzOffsetMinutes * 60_000;
  const start = new Date(startMs);
  const end = new Date(startMs + 24 * 60 * 60 * 1000);

  const itemSelect = {
    productId: true,
    productNameSnapshot: true,
    quantity: true,
    subtotal: true,
  } as const;

  // Whole-bill sales: counted on the order's creation day, as before.
  const paidOrders = await prisma.order.findMany({
    where: {
      tenantId: req.tenantId,
      status: 'paid',
      createdAt: { gte: start, lt: end },
      splits: { none: {} },
    },
    select: { paymentMethod: true, totalAmount: true, items: { select: itemSelect } },
  });

  // Split bills: money is counted by each paid part's paidAt (even while the order is still open);
  // the order itself counts once, on the day its last part was paid.
  const splitOrders = await prisma.order.findMany({
    where: {
      tenantId: req.tenantId,
      status: { in: ['open', 'paid'] },
      splits: { some: { status: 'paid', paidAt: { gte: start, lt: end } } },
    },
    select: {
      status: true,
      paymentMethod: true,
      totalAmount: true,
      splits: { where: { status: 'paid' }, select: { amount: true, paymentMethod: true, paidAt: true } },
      items: { select: itemSelect },
    },
  });

  const inDay = (d: Date | null) => d !== null && d >= start && d < end;
  const mapItems = (items: typeof paidOrders[number]['items']) =>
    items.map((i) => ({
      productId: i.productId,
      productNameSnapshot: i.productNameSnapshot,
      quantity: i.quantity,
      subtotal: Number(i.subtotal),
    }));

  res.json({
    data: {
      date: rawDate,
      ...buildDailyReport([
        ...paidOrders.map((o) => ({
          paymentMethod: o.paymentMethod,
          totalAmount: Number(o.totalAmount),
          items: mapItems(o.items),
        })),
        ...splitOrders.map((o) => {
          const lastPaidAt = o.splits.reduce<Date | null>(
            (max, p) => (p.paidAt && (!max || p.paidAt > max) ? p.paidAt : max),
            null,
          );
          return {
            paymentMethod: o.paymentMethod,
            totalAmount: Number(o.totalAmount),
            splits: o.splits
              .filter((p) => inDay(p.paidAt))
              .map((p) => ({ paymentMethod: p.paymentMethod, amount: Number(p.amount) })),
            completed: o.status === 'paid' && inDay(lastPaidAt),
            items: mapItems(o.items),
          };
        }),
      ]),
    },
  });
});
