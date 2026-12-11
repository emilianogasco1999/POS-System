import { Router, type Router as ExpressRouter } from 'express';
import { prisma } from '../../infrastructure/database/prisma.client.js';
import { AppError } from '../middlewares/error-handler.js';

export const publicRouter: ExpressRouter = Router();

/**
 * @openapi
 * /api/public/menu/{slug}:
 *   get:
 *     tags:
 *       - Public
 *     summary: Public menu of a business (available products grouped by category)
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Menu
 *       404:
 *         description: Unknown business or cancelled subscription
 */
publicRouter.get('/menu/:slug', async (req, res) => {
  const slug = String(req.params.slug).toLowerCase();
  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    select: { id: true, businessName: true, slug: true, whatsappNumber: true, subscriptionStatus: true },
  });
  if (!tenant || tenant.subscriptionStatus === 'cancelled') {
    throw new AppError(404, 'Menu not found');
  }

  const categories = await prisma.category.findMany({
    where: { tenantId: tenant.id, products: { some: { isAvailable: true } } },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      products: {
        where: { isAvailable: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, description: true, price: true, imageUrl: true },
      },
    },
  });

  res.json({
    data: {
      business: {
        name: tenant.businessName,
        slug: tenant.slug,
        canOrder: tenant.whatsappNumber !== null,
        ...(tenant.whatsappNumber !== null && { whatsappNumber: tenant.whatsappNumber }),
      },
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        products: c.products.map((p) => ({ ...p, price: Number(p.price) })),
      })),
    },
  });
});
