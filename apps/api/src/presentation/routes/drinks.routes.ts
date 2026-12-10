import { Router, type Router as ExpressRouter } from 'express';
import { createDrinkSchema, updateDrinkSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const drinksRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/drinks:
 *   get:
 *     tags: [Drinks]
 *     summary: List drinks catalog for the current tenant
 *     parameters:
 *       - in: query
 *         name: available
 *         schema: { type: boolean }
 *     responses:
 *       200:
 *         description: Drinks catalog
 */
drinksRouter.get('/', async (req, res) => {
  const availableParam = req.query.available;
  const where: { tenantId: number; isAvailable?: boolean } = { tenantId: req.tenantId };
  if (availableParam === 'true') where.isAvailable = true;
  if (availableParam === 'false') where.isAvailable = false;

  const drinks = await prisma.drink.findMany({
    where,
    orderBy: [{ isAvailable: 'desc' }, { name: 'asc' }],
  });

  res.json({ data: drinks });
});

/**
 * @openapi
 * /api/drinks:
 *   post:
 *     tags: [Drinks]
 *     summary: Create a new drink in the catalog
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, price]
 *             properties:
 *               name: { type: string, example: "Fernet con Coca 500ml" }
 *               description: { type: string, example: "Fernet Branca + Coca-Cola + hielo" }
 *               price: { type: number, example: 4500 }
 *               imageUrl: { type: string }
 *               isAvailable: { type: boolean, default: true }
 *     responses:
 *       201:
 *         description: Drink created
 */
drinksRouter.post('/', validateRequest(createDrinkSchema), async (req, res) => {
  const drink = await prisma.drink.create({
    data: {
      tenantId: req.tenantId,
      name: req.body.name,
      description: req.body.description ?? null,
      price: req.body.price,
      imageUrl: req.body.imageUrl ?? null,
      isAvailable: req.body.isAvailable ?? true,
    },
  });

  res.status(201).json({ data: drink });
});

/**
 * @openapi
 * /api/drinks/{id}:
 *   patch:
 *     tags: [Drinks]
 *     summary: Update drink details or toggle availability
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Drink updated
 */
drinksRouter.patch('/:id', validateRequest(updateDrinkSchema), async (req, res) => {
  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid drink ID');

  const existing = await prisma.drink.findFirst({ where: { id, tenantId: req.tenantId } });
  if (!existing) throw new AppError(404, 'Drink not found');

  const updated = await prisma.drink.update({
    where: { id },
    data: req.body,
  });

  res.json({ data: updated });
});
