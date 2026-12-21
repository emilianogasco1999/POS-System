import { Router, type Router as ExpressRouter } from 'express';
import { createCashRegisterSchema, updateCashRegisterSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const cashRegistersRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/cash-registers:
 *   get:
 *     tags: [CashRegisters]
 *     summary: List all cash registers for the tenant with open shift status
 *     responses:
 *       200:
 *         description: List of cash registers
 */
cashRegistersRouter.get('/', async (req, res) => {
  const [tenant, cashRegisters] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: req.tenantId }, select: { maxCashRegisters: true } }),
    prisma.cashRegister.findMany({
      where: { tenantId: req.tenantId },
      include: {
        cashShifts: {
          where: { status: 'open' },
          take: 1,
          select: { id: true, shiftNumber: true, openedAt: true, openedById: true, openingCash: true, plannedEndAt: true },
        },
      },
      orderBy: { id: 'asc' },
    }),
  ]);

  res.json({
    data: cashRegisters.map((cr) => ({
      id: cr.id,
      name: cr.name,
      isActive: cr.isActive,
      createdAt: cr.createdAt,
      openShift: cr.cashShifts[0] ?? null,
    })),
    meta: { maxCashRegisters: tenant?.maxCashRegisters ?? 2, total: cashRegisters.length },
  });
});

/**
 * @openapi
 * /api/cash-registers:
 *   post:
 *     tags: [CashRegisters]
 *     summary: Create a new cash register (enforces tenant max_cash_registers limit)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string, example: "Caja VIP" }
 *               isActive: { type: boolean, default: true }
 *     responses:
 *       201:
 *         description: Cash register created
 */
cashRegistersRouter.post(
  '/',
  requirePermission('settings.cash_registers'),
  validateRequest(createCashRegisterSchema),
  async (req, res) => {
  const { name, isActive } = req.body;

  const tenant = await prisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { maxCashRegisters: true },
  });
  if (!tenant) throw new AppError(404, 'Tenant not found');

  const currentCount = await prisma.cashRegister.count({ where: { tenantId: req.tenantId } });
  if (currentCount >= tenant.maxCashRegisters) {
    throw new AppError(403, `Plan limit reached: max ${tenant.maxCashRegisters} cash registers allowed`);
  }

  const cashRegister = await prisma.cashRegister.create({
    data: { tenantId: req.tenantId, name, isActive },
  });

  res.status(201).json({ data: cashRegister });
});

/**
 * @openapi
 * /api/cash-registers/{id}:
 *   patch:
 *     tags: [CashRegisters]
 *     summary: Update cash register name or active status
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Cash register updated
 */
cashRegistersRouter.patch(
  '/:id',
  requirePermission('settings.cash_registers'),
  validateRequest(updateCashRegisterSchema),
  async (req, res) => {
  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid cash register ID');

  const existing = await prisma.cashRegister.findFirst({ where: { id, tenantId: req.tenantId } });
  if (!existing) throw new AppError(404, 'Cash register not found');

  if (req.body.isActive === false && existing.isActive) {
    const openShift = await prisma.cashShift.findFirst({
      where: { tenantId: req.tenantId, cashRegisterId: id, status: 'open' },
      select: { id: true },
    });
    if (openShift) {
      throw new AppError(409, 'Close the open shift before deactivating this cash register', 'CASH_REGISTER_HAS_OPEN_SHIFT');
    }
  }

  const updated = await prisma.cashRegister.update({
    where: { id },
    data: req.body,
  });

  res.json({ data: updated });
});

