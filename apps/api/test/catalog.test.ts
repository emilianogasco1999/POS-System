import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, loginOperator, loginTenant, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
let a: TenantFixture;
let b: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('HU-0.3 categories', () => {
  it('creates a category and lists only the session tenant categories', async () => {
    const agent = await loginOperator(app, a);
    const created = await agent.post('/api/categories').send({ name: 'Hamburguesas' });
    expect(created.status).toBe(201);

    const res = await agent.get('/api/categories');
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { name: string }) => c.name).sort()).toEqual(['Bebidas', 'Hamburguesas']);
  });

  it('rejects a duplicated category name in the same tenant with 409', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.post('/api/categories').send({ name: 'Bebidas' });
    expect(res.status).toBe(409);
  });

  it('answers 404 when patching a category of another tenant', async () => {
    const agent = await loginOperator(app, a);
    const catB = await prisma.category.create({ data: { tenantId: b.tenantId, name: 'Ajena' } });
    const res = await agent.patch(`/api/categories/${catB.id}`).send({ name: 'Robada' });
    expect(res.status).toBe(404);
    expect((await prisma.category.findUniqueOrThrow({ where: { id: catB.id } })).name).toBe('Ajena');
  });

  it('answers 409 when renaming a category onto an existing name', async () => {
    const agent = await loginOperator(app, a);
    const other = await prisma.category.create({ data: { tenantId: a.tenantId, name: 'Postres' } });
    const res = await agent.patch(`/api/categories/${other.id}`).send({ name: 'Bebidas' });
    expect(res.status).toBe(409);
  });

  it('keeps sortOrder on a partial category update', async () => {
    const agent = await loginOperator(app, a);
    const cat = await prisma.category.create({ data: { tenantId: a.tenantId, name: 'Postres', sortOrder: 7 } });
    const res = await agent.patch(`/api/categories/${cat.id}`).send({ name: 'Dulces' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'Dulces', sortOrder: 7 });
  });
});

describe('HU-0.3 products', () => {
  it('requires name, price, category and station', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.post('/api/products').send({ name: 'Papas', price: 500 });
    expect(res.status).toBe(400);
  });

  it('creates a kitchen product inside a category', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent
      .post('/api/products')
      .send({ name: 'Hamburguesa clásica', price: 8500, categoryId: a.categoryId, station: 'kitchen' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'Hamburguesa clásica', station: 'kitchen', categoryId: a.categoryId });
  });

  it('rejects a category from another tenant', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent
      .post('/api/products')
      .send({ name: 'Intruso', price: 100, categoryId: b.categoryId, station: 'bar' });
    expect(res.status).toBe(404);
  });

  it('hides unavailable products from the POS listing', async () => {
    const agent = await loginOperator(app, a);
    await agent.patch(`/api/products/${a.productId}`).send({ isAvailable: false });
    const res = await agent.get('/api/products?available=true');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('includes the category in the listing', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.get('/api/products');
    expect(res.body.data[0]).toMatchObject({ id: a.productId, station: 'bar', category: { id: a.categoryId, name: 'Bebidas' } });
  });

  it('cannot move a product to another tenant category', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.patch(`/api/products/${a.productId}`).send({ categoryId: b.categoryId });
    expect(res.status).toBe(404);
  });
});

describe('HU-0.3 sales with products', () => {
  it('snapshots the product name and price in the order item', async () => {
    const agent = await loginOperator(app, a);
    const shift = await agent.post('/api/cash-shifts/open').send({ cashRegisterId: a.cashRegisterId, openingCash: 0 });
    const order = await agent
      .post('/api/orders')
      .send({ cashRegisterId: a.cashRegisterId, cashShiftId: shift.body.data.id, paymentMethod: 'cash', items: [{ productId: a.productId, quantity: 2 }] });
    expect(order.status).toBe(201);
    expect(order.body.data.items[0]).toMatchObject({ productId: a.productId, productNameSnapshot: 'Cerveza a', quantity: 2 });
  });
});

describe('HU-0.5 tables guard', () => {
  it('answers 401 on /api/tables with a business session but no operator', async () => {
    const agent = await loginTenant(app, a.email);
    const res = await agent.get('/api/tables');
    expect(res.status).toBe(401);
  });
});
