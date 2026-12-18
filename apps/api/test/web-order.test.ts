import express from 'express';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPublicOrderLimiter } from '../src/presentation/middlewares/rate-limiter.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { createTenant, resetDatabase, type TenantFixture } from './helpers.js';

const app = createApp();
let a: TenantFixture;

const customer = { customerName: 'Ana Pérez', customerPhone: '+54 9 11 5555-1234', fulfillment: 'pickup' as const };

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  await prisma.tenant.update({ where: { id: a.tenantId }, data: { whatsappNumber: '5491155551234' } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('HU-2.2 public web order', () => {
  it('persists a pending web order and returns a wa.me URL with the order data', async () => {
    const res = await request(app)
      .post('/api/public/menu/bar-a/orders')
      .send({
        ...customer,
        fulfillment: 'delivery',
        deliveryAddress: 'Alberdi 123',
        customerNote: 'Tocar timbre',
        items: [{ productId: a.productId, quantity: 2, note: 'bien frío' }],
      });
    expect(res.status).toBe(201);
    const { id, ticketNumber, totalAmount, whatsappUrl } = res.body.data;
    expect(totalAmount).toBe(2000);

    const order = await prisma.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
    expect(order).toMatchObject({
      tenantId: a.tenantId,
      channel: 'web',
      status: 'pending',
      fulfillment: 'delivery',
      customerName: 'Ana Pérez',
      customerPhone: '+54 9 11 5555-1234',
      deliveryAddress: 'Alberdi 123',
      customerNote: 'Tocar timbre',
      cashRegisterId: null,
      cashShiftId: null,
      createdById: null,
      ticketNumber,
    });
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({ quantity: 2, note: 'bien frío' });

    const prefix = 'https://wa.me/5491155551234?text=';
    expect(whatsappUrl.startsWith(prefix)).toBe(true);
    const text = decodeURIComponent(whatsappUrl.slice(prefix.length));
    expect(text).toContain(`#${ticketNumber}`);
    expect(text).toContain('2 x Cerveza a (bien frío)');
    expect(text).toMatch(/2\.000,00/);
    expect(text).toContain('Delivery');
    expect(text).toContain('Alberdi 123');
    expect(text).toContain('Ana Pérez');
    expect(text).toContain('+54 9 11 5555-1234');
    expect(text).toContain('Tocar timbre');
  });

  it('continues the ticket sequence shared with POS orders', async () => {
    const r1 = await request(app).post('/api/public/menu/bar-a/orders').send({ ...customer, items: [{ productId: a.productId, quantity: 1 }] });
    const r2 = await request(app).post('/api/public/menu/bar-a/orders').send({ ...customer, items: [{ productId: a.productId, quantity: 1 }] });
    expect(r2.body.data.ticketNumber).toBe(r1.body.data.ticketNumber + 1);
  });

  it('rejects delivery without address with 400', async () => {
    const res = await request(app)
      .post('/api/public/menu/bar-a/orders')
      .send({ ...customer, fulfillment: 'delivery', items: [{ productId: a.productId, quantity: 1 }] });
    expect(res.status).toBe(400);
    expect(await prisma.order.count()).toBe(0);
  });

  it('answers 409 ORDERING_DISABLED when the business has no WhatsApp number', async () => {
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { whatsappNumber: null } });
    const res = await request(app).post('/api/public/menu/bar-a/orders').send({ ...customer, items: [{ productId: a.productId, quantity: 1 }] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ORDERING_DISABLED');
    expect(await prisma.order.count()).toBe(0);
  });

  it('rejects a paused product with 400 and persists nothing', async () => {
    await prisma.product.update({ where: { id: a.productId }, data: { isAvailable: false } });
    const res = await request(app).post('/api/public/menu/bar-a/orders').send({ ...customer, items: [{ productId: a.productId, quantity: 1 }] });
    expect(res.status).toBe(400);
    expect(await prisma.order.count()).toBe(0);
  });

  it('answers 404 for an unknown slug and for a cancelled subscription', async () => {
    const body = { ...customer, items: [{ productId: a.productId, quantity: 1 }] };
    expect((await request(app).post('/api/public/menu/nope/orders').send(body)).status).toBe(404);
    await prisma.tenant.update({ where: { id: a.tenantId }, data: { subscriptionStatus: 'cancelled' } });
    expect((await request(app).post('/api/public/menu/bar-a/orders').send(body)).status).toBe(404);
  });

  it('does not accept products from another tenant', async () => {
    const b = await createTenant('b');
    const res = await request(app).post('/api/public/menu/bar-a/orders').send({ ...customer, items: [{ productId: b.productId, quantity: 1 }] });
    expect(res.status).toBe(400);
    expect(await prisma.order.count()).toBe(0);
  });

  it('survives concurrent orders: all 201 with distinct ticket numbers (D1)', async () => {
    const body = { ...customer, items: [{ productId: a.productId, quantity: 1 }] };
    const results = await Promise.all(
      Array.from({ length: 5 }, () => request(app).post('/api/public/menu/bar-a/orders').send(body)),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const tickets = results.map((r) => r.body.data.ticketNumber as number);
    expect(new Set(tickets).size).toBe(5);
    expect(await prisma.order.count({ where: { channel: 'web', status: 'pending' } })).toBe(5);
  });

  it('rate-limits only when the dedicated limiter max is exceeded, with RATE_LIMITED code (D5)', async () => {
    const limited = express();
    limited.post('/orders', createPublicOrderLimiter(2), (_req, res) => {
      res.status(201).json({});
    });
    limited.post('/other', (_req, res) => {
      res.status(201).json({});
    });
    expect((await request(limited).post('/orders')).status).toBe(201);
    expect((await request(limited).post('/orders')).status).toBe(201);
    const blocked = await request(limited).post('/orders');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: 'Too many orders. Please try again later.', code: 'RATE_LIMITED' });
    expect((await request(limited).post('/other')).status).toBe(201);
  });

  it('persists chosen payment method and cashPaidWith, and rejects cashPaidWith below total', async () => {
    const bad = await request(app).post('/api/public/menu/bar-a/orders').send({
      ...customer,
      paymentMethod: 'cash',
      cashPaidWith: 500,
      items: [{ productId: a.productId, quantity: 2 }],
    });
    expect(bad.status).toBe(400);

    const ok = await request(app).post('/api/public/menu/bar-a/orders').send({
      ...customer,
      paymentMethod: 'cash',
      cashPaidWith: 5000,
      items: [{ productId: a.productId, quantity: 2 }],
    });
    expect(ok.status).toBe(201);
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: ok.body.data.id } });
    expect(saved.paymentMethod).toBe('cash');
    expect(Number(saved.cashPaidWith)).toBe(5000);

    const transfer = await request(app).post('/api/public/menu/bar-a/orders').send({
      ...customer,
      paymentMethod: 'transfer',
      items: [{ productId: a.productId, quantity: 1 }],
    });
    expect(transfer.status).toBe(201);
    const savedTransfer = await prisma.order.findUniqueOrThrow({ where: { id: transfer.body.data.id } });
    expect(savedTransfer.paymentMethod).toBe('transfer');
    expect(savedTransfer.cashPaidWith).toBeNull();
  });
});
