import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
let a: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('HU-2.1 public menu', () => {
  it('returns 404 for an unknown slug', async () => {
    const res = await request(app).get('/api/public/menu/does-not-exist');
    expect(res.status).toBe(404);
  });

  it('returns 404 when the subscription is cancelled', async () => {
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { subscriptionStatus: 'cancelled' } });
    const res = await request(app).get('/api/public/menu/bar-a');
    expect(res.status).toBe(404);
  });

  it('lists available products grouped by category without any session', async () => {
    const food = await prisma.category.create({
      data: { tenantId: a.tenantId, name: 'Comidas', sortOrder: 0 },
    });
    await prisma.category.update({ where: { id: a.categoryId }, data: { sortOrder: 1 } });
    await prisma.product.create({
      data: {
        tenantId: a.tenantId,
        categoryId: food.id,
        name: 'Hamburguesa',
        description: 'Con papas',
        price: 5500,
        station: 'kitchen',
      },
    });

    const res = await request(app).get('/api/public/menu/bar-a');
    expect(res.status).toBe(200);
    expect(res.body.data.business).toEqual({ name: 'Bar a', slug: 'bar-a', canOrder: false });
    const categories = res.body.data.categories as Array<{
      id: number;
      name: string;
      products: Array<Record<string, unknown>>;
    }>;
    expect(categories.map((c) => c.name)).toEqual(['Comidas', 'Bebidas']);
    expect(categories[0]!.products).toEqual([
      expect.objectContaining({ name: 'Hamburguesa', description: 'Con papas', price: 5500 }),
    ]);
    expect(Object.keys(categories[0]!.products[0]!).sort()).toEqual(
      ['description', 'id', 'imageUrl', 'name', 'price'].sort(),
    );
  });

  it('hides paused products and omits empty categories', async () => {
    await prisma.product.update({ where: { id: a.productId }, data: { isAvailable: false } });
    await prisma.category.create({ data: { tenantId: a.tenantId, name: 'Vacía' } });

    const res = await request(app).get('/api/public/menu/bar-a');
    expect(res.status).toBe(200);
    expect(res.body.data.categories).toEqual([]);
  });

  it('does not show products of other businesses', async () => {
    await createTenant('b');
    const res = await request(app).get('/api/public/menu/bar-a');
    const names = (res.body.data.categories as Array<{ products: Array<{ name: string }> }>).flatMap((c) =>
      c.products.map((p) => p.name),
    );
    expect(names).toEqual(['Cerveza a']);
  });

  it('canOrder is true and the number is exposed only when WhatsApp is set', async () => {
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { whatsappNumber: '5493815551234' } });
    const res = await request(app).get('/api/public/menu/bar-a');
    expect(res.body.data.business).toEqual({
      name: 'Bar a',
      slug: 'bar-a',
      canOrder: true,
      whatsappNumber: '5493815551234',
    });
  });

  it('never exposes sensitive tenant fields', async () => {
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { internalNotes: 'secret note' } });
    const res = await request(app).get('/api/public/menu/bar-a');
    const raw = JSON.stringify(res.body);
    for (const leaked of ['a@tano.test', 'passwordHash', 'password_hash', 'plan', 'internalNotes', 'secret note']) {
      expect(raw).not.toContain(leaked);
    }
  });
});
