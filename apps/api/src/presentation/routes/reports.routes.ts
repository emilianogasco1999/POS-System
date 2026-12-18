import { Router, type Router as ExpressRouter } from 'express';
import { orderOrigin } from '@tano/shared';
import { businessDayOf, businessDayRange } from '../../domain/business-day.js';
import { buildDailyReport } from '../../domain/daily-report.js';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';

export const reportsRouter: ExpressRouter = Router();

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

reportsRouter.get('/daily', requirePermission('reports.daily'), async (req, res) => {
  // The report's day is the bar's business day (06:00 to 06:00, Argentina time), not a calendar day.
  const rawDate =
    typeof req.query.date === 'string' && req.query.date.trim()
      ? req.query.date.trim()
      : businessDayOf(new Date());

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
  const { start, end } = businessDayRange(rawDate);

  const originSelect = { channel: true, fulfillment: true, tableId: true, accountName: true } as const;
  const itemSelect = {
    productId: true,
    productNameSnapshot: true,
    quantity: true,
    subtotal: true,
  } as const;

  // Whole-bill sales: counted on the business day of the order's creation.
  const paidOrders = await prisma.order.findMany({
    where: {
      tenantId: req.tenantId,
      status: 'paid',
      createdAt: { gte: start, lt: end },
      splits: { none: {} },
    },
    select: { ...originSelect, paymentMethod: true, totalAmount: true, items: { select: itemSelect } },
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
      ...originSelect,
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
          origin: orderOrigin(o),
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
            origin: orderOrigin(o),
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
