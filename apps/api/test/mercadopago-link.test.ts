import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { setPaymentGatewayForTests } from '../src/infrastructure/payment-gateway-registry.js';
import { PaymentGatewayError } from '../src/application/payment-gateway.js';
import { decryptSecret, parseCredentialsKey } from '../src/infrastructure/crypto/secret-box.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';
import { FakePaymentGateway } from './fakes/fake-payment-gateway.js';
import {
  createOperatorProfile,
  createTenant,
  loginOperator,
  loginTenant,
  resetDatabase,
  type TenantFixture,
} from './helpers.js';

const app = createApp();
const TOKEN = 'APP_USR-valid-token-0001-1234';
const store = { city: 'San Miguel de Tucumán', state: 'Tucumán', latitude: -26.8241, longitude: -65.2226 };
let a: TenantFixture;
let b: TenantFixture;
let gateway: FakePaymentGateway;
const originalKey = env.MP_CREDENTIALS_KEY;

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant('a');
  b = await createTenant('b');
  gateway = new FakePaymentGateway();
  setPaymentGatewayForTests(gateway);
  env.MP_CREDENTIALS_KEY = originalKey;
});

afterEach(() => {
  setPaymentGatewayForTests(null);
  env.MP_CREDENTIALS_KEY = originalKey;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Mercado Pago link (HU-3.1)', () => {
  it('links with a valid token and never returns it (only the last 4)', async () => {
    const agent = await loginOperator(app, a);
    const put = await agent
      .put('/api/payment-settings/mercadopago')
      .send({ accessToken: TOKEN, webhookSecret: 'whsec-super-secret', store });
    expect(put.status).toBe(200);
    expect(put.body.data).toMatchObject({
      linked: true,
      tokenLast4: '1234',
      userId: '98765',
      webhookSecretSet: true,
    });
    expect(put.body.data.webhookUrl).toMatch(/\/api\/webhooks\/mercadopago\?tenant=bar-a$/);

    const get = await agent.get('/api/payment-settings/mercadopago');
    expect(get.status).toBe(200);
    expect(get.body.data.linked).toBe(true);
    expect(get.body.data.tokenLast4).toBe('1234');
    expect(get.body.data.linkedAt).toBeTruthy();
    for (const body of [put.text, get.text]) {
      expect(body).not.toContain(TOKEN);
      expect(body).not.toContain('whsec-super-secret');
    }

    const status = await agent.get('/api/payment-settings/status');
    expect(status.body.data).toEqual({ mercadoPagoEnabled: true });
  });

  it('stores the token and the webhook secret encrypted', async () => {
    const agent = await loginOperator(app, a);
    await agent
      .put('/api/payment-settings/mercadopago')
      .send({ accessToken: TOKEN, webhookSecret: 'whsec-super-secret', store })
      .expect(200);
    const row = await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } });
    expect(row.mpAccessTokenEnc).toBeTruthy();
    expect(row.mpAccessTokenEnc).not.toContain(TOKEN);
    expect(row.mpWebhookSecretEnc).not.toContain('whsec-super-secret');
    const key = parseCredentialsKey(originalKey!);
    expect(decryptSecret(row.mpAccessTokenEnc!, key)).toBe(TOKEN);
    expect(decryptSecret(row.mpWebhookSecretEnc!, key)).toBe('whsec-super-secret');
    expect(row.mpTokenLast4).toBe('1234');
    expect(row.mpUserId).toBe('98765');
    expect(row.mpStoreId).toMatch(/^store-/);
    expect(row.mpLinkedAt).not.toBeNull();
    // The token is only ever handed to the gateway, once to validate and again to create the store.
    expect(gateway.calls.every((c) => c.token === TOKEN)).toBe(true);
  });

  it('rejects an invalid token (400 MP_INVALID_TOKEN) and saves nothing', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent
      .put('/api/payment-settings/mercadopago')
      .send({ accessToken: 'APP_USR-not-a-real-token-9999', store });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('MP_INVALID_TOKEN');
    const row = await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } });
    expect(row.mpAccessTokenEnc).toBeNull();
    expect(row.mpLinkedAt).toBeNull();
    const get = await agent.get('/api/payment-settings/mercadopago');
    expect(get.body.data.linked).toBe(false);
    expect((await agent.get('/api/payment-settings/status')).body.data.mercadoPagoEnabled).toBe(false);
  });

  it('answers 502 MP_UNAVAILABLE when Mercado Pago is down and saves nothing', async () => {
    gateway.failNext.getAccount = new PaymentGatewayError('UNAVAILABLE', 503, 'down');
    const agent = await loginOperator(app, a);
    const res = await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, store });
    expect(res.status).toBe(502);
    expect(res.body.code).toBe('MP_UNAVAILABLE');
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } })).mpAccessTokenEnc).toBeNull();
  });

  it('answers 503 MP_NOT_CONFIGURED when MP_CREDENTIALS_KEY is missing', async () => {
    env.MP_CREDENTIALS_KEY = undefined;
    const agent = await loginOperator(app, a);
    const res = await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, store });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('MP_NOT_CONFIGURED');
    expect(gateway.calls).toHaveLength(0);
    // Reading still works without the key.
    expect((await agent.get('/api/payment-settings/mercadopago')).status).toBe(200);
  });

  it('validates the body (400)', async () => {
    const agent = await loginOperator(app, a);
    const res = await agent.put('/api/payment-settings/mercadopago').send({ accessToken: 'x' });
    expect(res.status).toBe(400);
    expect(gateway.calls).toHaveLength(0);
  });

  it('requires settings.business to read or change the link (403) but not for /status', async () => {
    const cashier = await createOperatorProfile(a.tenantId, a.roles['Cajero']!.id, 'Cajero Uno', '2468');
    const agent = await loginTenant(app, a.email);
    await agent.post('/api/profiles/pin-login').send({ profileId: cashier.id, pin: '2468' }).expect(200);

    const get = await agent.get('/api/payment-settings/mercadopago');
    expect(get.status).toBe(403);
    expect(get.body.code).toBe('PERMISSION_REQUIRED');
    expect((await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, store })).status).toBe(403);
    expect((await agent.delete('/api/payment-settings/mercadopago')).status).toBe(403);

    const status = await agent.get('/api/payment-settings/status');
    expect(status.status).toBe(200);
    expect(status.body.data).toEqual({ mercadoPagoEnabled: false });
  });

  it('requires an operator session (401)', async () => {
    const agent = await loginTenant(app, a.email);
    expect((await agent.get('/api/payment-settings/mercadopago')).status).toBe(401);
    expect((await agent.get('/api/payment-settings/status')).status).toBe(401);
  });

  it('isolates tenants', async () => {
    const agentA = await loginOperator(app, a);
    await agentA.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, store }).expect(200);
    const agentB = await loginOperator(app, b);
    const get = await agentB.get('/api/payment-settings/mercadopago');
    expect(get.body.data.linked).toBe(false);
    expect(get.body.data.tokenLast4).toBeNull();
    expect((await agentB.get('/api/payment-settings/status')).body.data.mercadoPagoEnabled).toBe(false);
    await agentB.delete('/api/payment-settings/mercadopago').expect(200);
    expect((await agentA.get('/api/payment-settings/status')).body.data.mercadoPagoEnabled).toBe(true);
  });

  it('DELETE unlinks and clears every mp_* field, including the cash registers', async () => {
    const agent = await loginOperator(app, a);
    await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, webhookSecret: 'sec', store }).expect(200);
    await prisma.cashRegister.update({ where: { id: a.cashRegisterId }, data: { mpExternalPosId: 'tanocaja1' } });

    const del = await agent.delete('/api/payment-settings/mercadopago');
    expect(del.status).toBe(200);
    expect(del.body.data.linked).toBe(false);
    const row = await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } });
    expect(row).toMatchObject({
      mpAccessTokenEnc: null,
      mpTokenLast4: null,
      mpUserId: null,
      mpStoreId: null,
      mpWebhookSecretEnc: null,
      mpLinkedAt: null,
    });
    const reg = await prisma.cashRegister.findUniqueOrThrow({ where: { id: a.cashRegisterId } });
    expect(reg.mpExternalPosId).toBeNull();
    expect((await agent.get('/api/payment-settings/status')).body.data.mercadoPagoEnabled).toBe(false);
  });

  it('re-linking with the same Mercado Pago user keeps the store and the POS ids', async () => {
    const agent = await loginOperator(app, a);
    await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, webhookSecret: 'sec', store }).expect(200);
    const first = await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } });
    await prisma.cashRegister.update({ where: { id: a.cashRegisterId }, data: { mpExternalPosId: 'tanocaja1' } });

    await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, store }).expect(200);
    const second = await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } });
    expect(second.mpStoreId).toBe(first.mpStoreId);
    expect(gateway.callsOf('createStore')).toHaveLength(1);
    // Omitting the webhook secret keeps the stored one.
    expect(second.mpWebhookSecretEnc).toBeTruthy();
    expect((await prisma.cashRegister.findUniqueOrThrow({ where: { id: a.cashRegisterId } })).mpExternalPosId).toBe('tanocaja1');
  });

  it('re-linking with another Mercado Pago user clears the POS ids and the old webhook secret', async () => {
    gateway.validTokens.set('APP_USR-other-account-0002-5678', '11111');
    const agent = await loginOperator(app, a);
    await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, webhookSecret: 'sec', store }).expect(200);
    await prisma.cashRegister.update({ where: { id: a.cashRegisterId }, data: { mpExternalPosId: 'tanocaja1' } });

    const res = await agent
      .put('/api/payment-settings/mercadopago')
      .send({ accessToken: 'APP_USR-other-account-0002-5678', store });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ userId: '11111', tokenLast4: '5678', webhookSecretSet: false });
    expect((await prisma.cashRegister.findUniqueOrThrow({ where: { id: a.cashRegisterId } })).mpExternalPosId).toBeNull();
  });

  it('reuses a store that already exists in Mercado Pago for this tenant', async () => {
    gateway.stores.set(`tano-${a.tenantId}`, { id: 'existing-store', externalId: `tano-${a.tenantId}` });
    const agent = await loginOperator(app, a);
    await agent.put('/api/payment-settings/mercadopago').send({ accessToken: TOKEN, store }).expect(200);
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: a.tenantId } })).mpStoreId).toBe('existing-store');
    expect(gateway.callsOf('createStore')).toHaveLength(0);
  });
});
