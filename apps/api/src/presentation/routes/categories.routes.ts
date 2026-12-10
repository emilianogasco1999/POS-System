import { Router, type Router as ExpressRouter } from 'express';
import { createCategorySchema, updateCategorySchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const categoriesRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/categories:
 *   get:
 *     tags:
 *       - Categories
 *     summary: Lists the tenant categories in display order
 *     responses:
 *       200:
 *         description: Category list
 */
categoriesRouter.get('/', requirePermission('catalog.view'), async (req, res) => {
  const categories = await prisma.category.findMany({
    where: { tenantId: req.tenantId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  res.json({ data: categories });
});

/**
 * @openapi
 * /api/categories:
 *   post:
 *     tags:
 *       - Categories
 *     summary: Creates a category
 *     responses:
 *       201:
 *         description: Category created
 *       409:
 *         description: A category with that name already exists
 */
categoriesRouter.post(
  '/',
  requirePermission('catalog.edit'),
  validateRequest(createCategorySchema),
  async (req, res) => {
  const category = await prisma.category.create({
    data: { tenantId: req.tenantId, name: req.body.name, sortOrder: req.body.sortOrder ?? 0 },
  });
  res.status(201).json({ data: category });
});

/**
 * @openapi
 * /api/categories/{id}:
 *   patch:
 *     tags:
 *       - Categories
 *     summary: Renames or reorders a category
 *     responses:
 *       200:
 *         description: Category updated
 */
categoriesRouter.patch(
  '/:id',
  requirePermission('catalog.edit'),
  validateRequest(updateCategorySchema),
  async (req, res) => {
  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid category ID');

  const existing = await prisma.category.findFirst({ where: { id, tenantId: req.tenantId } });
  if (!existing) throw new AppError(404, 'Category not found');

  const updated = await prisma.category.update({ where: { id }, data: req.body });
  res.json({ data: updated });
});
