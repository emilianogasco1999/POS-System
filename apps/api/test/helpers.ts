import { nextShiftNumber } from '../src/application/cash-shift-number.js';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { Express } from 'express';
import { createTenantWithBaseRoles } from '../src/application/roles/seed-base-roles.js';
import { prisma } from '../src/infrastructure/database/prisma.client.js';

export const PASSWORD = 'secret123';
export const PIN = '1234';

/** Removes every row so each test file starts from an empty database. */
export async function resetDatabase(): Promise<void> {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export interface TenantFixture {
  tenantId: number;
  email: string;
  profileId: number;
  cashRegisterId: number;
  categoryId: number;
  productId: number;
  roles: Record<string, { id: number; name: string; isSystem: boolean }>;
}

/** Creates a tenant with the 6 base roles, one admin profile, one cash register, one category and one product. */
export async function createTenant(slug: string): Promise<TenantFixture> {
  const email = `${slug}@tano.test`;
  const { tenant, roles } = await createTenantWithBaseRoles(prisma, {
    businessName: `Bar ${slug}`,
    slug: `bar-${slug.toLowerCase()}`,
    email,
    passwordHash: await bcrypt.hash(PASSWORD, 4),
  });
  const adminRole = roles['Administrador']!;
  const profile = await prisma.profile.create({
    data: {
      tenantId: tenant.id,
      name: `Cajero ${slug}`,
      roleId: adminRole.id,
      pinHash: await bcrypt.hash(PIN, 4),
    },
  });
  const cashRegister = await prisma.cashRegister.create({ data: { tenantId: tenant.id, name: `Caja ${slug}` } });
  const category = await prisma.category.create({ data: { tenantId: tenant.id, name: 'Bebidas' } });
  const product = await prisma.product.create({
    data: { tenantId: tenant.id, categoryId: category.id, name: `Cerveza ${slug}`, price: 1000, station: 'bar' },
  });
  return {
    tenantId: tenant.id,
    email,
    profileId: profile.id,
    cashRegisterId: cashRegister.id,
    categoryId: category.id,
    productId: product.id,
    roles,
  };
}

/** Creates an extra operator profile for an existing tenant and role. */
export async function createOperatorProfile(
  tenantId: number,
  roleId: number,
  name: string,
  pin = PIN,
) {
  return prisma.profile.create({
    data: {
      tenantId,
      roleId,
      name,
      pinHash: await bcrypt.hash(pin, 4),
    },
  });
}

/** Logs the tenant in and returns an agent that keeps the session cookie. */
export async function loginTenant(app: Express, email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/tenants/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`tenant login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

/** Logs the tenant and the operator in. */
export async function loginOperator(app: Express, fixture: TenantFixture) {
  const agent = await loginTenant(app, fixture.email);
  const res = await agent.post('/api/profiles/pin-login').send({ profileId: fixture.profileId, pin: PIN });
  if (res.status !== 200) throw new Error(`pin login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

/** Switches the tenant to the premium plan (tables, kitchen display). */
export async function makePremium(tenantId: number): Promise<void> {
  await prisma.tenant.update({ where: { id: tenantId }, data: { plan: 'premium' } });
}

/** Opens a cash shift on the fixture's register and returns its id. */
export async function openShiftFor(fixture: TenantFixture, cashRegisterId = fixture.cashRegisterId): Promise<number> {
  const shift = await prisma.cashShift.create({
    data: { tenantId: fixture.tenantId, shiftNumber: await nextShiftNumber(prisma, fixture.tenantId), cashRegisterId, openedById: fixture.profileId, openingCash: 0 },
  });
  return shift.id;
}

/** Creates a table for the tenant. */
export async function createTable(tenantId: number, name: string, area: string | null = 'Salón') {
  return prisma.table.create({ data: { tenantId, name, area } });
}
