import { Router, type Router as ExpressRouter } from 'express';
import { createProductSchema, updateProductSchema } from '@tano/shared';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';
import { hasOperatorPermission, requirePermission } from '../middlewares/permissions.js';
import { validateRequest } from '../middlewares/validate-request.js';

export const productsRouter: ExpressRouter = Router();

const categorySelect = { select: { id: true, name: true } } as const;

/** Fails with 404 unless the category belongs to the tenant. */
async function assertCategory(tenantId: number, categoryId: number): Promise<void> {
  const category = await prisma.category.findFirst({ where: { id: categoryId, tenantId } });
  if (!category) throw new AppError(404, 'Category not found');
}

/**
 * @openapi
 * /api/products:
 *   get:
 *     tags:
 *       - Products
 *     summary: Lists the tenant products with their category
 *     parameters:
 *       - in: query
 *         name: available
 *         schema: { type: string, enum: ['true', 'false'] }
 *     responses:
 *       200:
 *         description: Product list
 */
productsRouter.get('/', requirePermission('catalog.view'), async (req, res) => {
  const availableParam = req.query.available;
  const where: { tenantId: number; isAvailable?: boolean } = { tenantId: req.tenantId };
  if (availableParam === 'true') where.isAvailable = true;
  if (availableParam === 'false') where.isAvailable = false;

  const products = await prisma.product.findMany({
    where,
    include: { category: categorySelect },
    orderBy: [{ isAvailable: 'desc' }, { category: { sortOrder: 'asc' } }, { name: 'asc' }],
  });

  res.json({ data: products });
});

/**
 * @openapi
 * /api/products:
 *   post:
 *     tags:
 *       - Products
 *     summary: Creates a product (drink or dish) in a category
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, price, categoryId, station]
 *             properties:
 *               name: { type: string, example: Hamburguesa clásica }
 *               price: { type: number, example: 8500 }
 *               categoryId: { type: integer, example: 1 }
 *               station: { type: string, enum: [bar, kitchen] }
 *     responses:
 *       201:
 *         description: Product created
 */
productsRouter.post(
  '/',
  requirePermission('catalog.edit'),
  validateRequest(createProductSchema),
  async (req, res) => {
  await assertCategory(req.tenantId, req.body.categoryId);

  const product = await prisma.product.create({
    data: {
      tenantId: req.tenantId,
      categoryId: req.body.categoryId,
      name: req.body.name,
      description: req.body.description ?? null,
      price: req.body.price,
      station: req.body.station,
      imageUrl: req.body.imageUrl ?? null,
      isAvailable: req.body.isAvailable ?? true,
    },
    include: { category: categorySelect },
  });

  res.status(201).json({ data: product });
});

/**
 * @openapi
 * /api/products/{id}:
 *   patch:
 *     tags:
 *       - Products
 *     summary: Updates a product
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Product updated
 */
productsRouter.patch('/:id', validateRequest(updateProductSchema), async (req, res) => {
  const bodyKeys = Object.keys(req.body).filter((key) => req.body[key] !== undefined);
  const onlyAvailability = bodyKeys.length === 1 && bodyKeys[0] === 'isAvailable';
  if (onlyAvailability) {
    if (!hasOperatorPermission(req, 'catalog.availability', 'catalog.edit')) {
      throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
    }
  } else if (!hasOperatorPermission(req, 'catalog.edit')) {
    throw new AppError(403, 'Insufficient permissions', 'PERMISSION_REQUIRED');
  }

  const id = Number.parseInt(String(req.params.id), 10);
  if (!Number.isInteger(id)) throw new AppError(400, 'Invalid product ID');

  const existing = await prisma.product.findFirst({ where: { id, tenantId: req.tenantId } });
  if (!existing) throw new AppError(404, 'Product not found');
  if (req.body.categoryId !== undefined) await assertCategory(req.tenantId, req.body.categoryId);

  const updated = await prisma.product.update({
    where: { id },
    data: req.body,
    include: { category: categorySelect },
  });

  res.json({ data: updated });
});
