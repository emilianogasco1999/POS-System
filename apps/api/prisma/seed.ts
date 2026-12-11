import path from 'node:path';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { ensureBaseRolesForTenant } from '../src/application/roles/seed-base-roles.js';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ override: true });

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('admin1234', 10);
  const pinHash = await bcrypt.hash('123456', 10);

  const tenant = await prisma.tenant.upsert({
    where: { email: 'demo@tano.local' },
    // Keep the demo menu reachable at /m/bar-demo on databases seeded before MVP2.
    // The demo business runs on the Premium plan so tables and the kitchen display are available.
    update: { slug: 'bar-demo', plan: 'premium' },
    create: {
      businessName: 'Tano Bar Demo',
      email: 'demo@tano.local',
      slug: 'bar-demo',
      whatsappNumber: '5493810000000',
      passwordHash,
      subscriptionStatus: 'active',
      maxCashRegisters: 6,
      plan: 'premium',
    },
  });

  // Dev-only platform superadmin; never created with a known password in production.
  if (process.env.NODE_ENV !== 'production') {
    await prisma.platformAdmin.upsert({
      where: { email: 'superadmin@tano.local' },
      update: {},
      create: {
        email: 'superadmin@tano.local',
        name: 'Superadmin Demo',
        passwordHash: await bcrypt.hash('superadmin1234', 10),
      },
    });
  }

  const roles = await ensureBaseRolesForTenant(prisma, tenant.id);

  const existingProfiles = await prisma.profile.count({ where: { tenantId: tenant.id } });
  if (existingProfiles === 0) {
    await prisma.profile.createMany({
      data: [
        { tenantId: tenant.id, name: 'Broicad', roleId: roles['Administrador']!.id, pinHash },
        { tenantId: tenant.id, name: 'Encargado Demo', roleId: roles['Encargado']!.id, pinHash },
        { tenantId: tenant.id, name: 'Leonardo', roleId: roles['Cajero']!.id, pinHash },
        { tenantId: tenant.id, name: 'Alexa', roleId: roles['Cajero']!.id, pinHash },
      ],
    });
  }

  for (const name of ['Barra Principal', 'Barra VIP', 'Barra Terraza']) {
    await prisma.cashRegister.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      update: {},
      create: { tenantId: tenant.id, name, isActive: true },
    });
  }

  for (let n = 1; n <= 8; n++) {
    await prisma.table.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: `Mesa ${n}` } },
      update: {},
      create: { tenantId: tenant.id, name: `Mesa ${n}`, area: 'Salón', sortOrder: n },
    });
  }

  const categories = [
    { name: 'Tragos', sortOrder: 0 },
    { name: 'Bebidas', sortOrder: 1 },
    { name: 'Comidas', sortOrder: 2 },
  ];
  const categoryIds: Record<string, number> = {};
  for (const category of categories) {
    const row = await prisma.category.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: category.name } },
      update: {},
      create: { tenantId: tenant.id, ...category },
    });
    categoryIds[category.name] = row.id;
  }

  const existingProducts = await prisma.product.count({ where: { tenantId: tenant.id } });
  if (existingProducts === 0) {
    const products: Array<{
      category: string;
      station: 'bar' | 'kitchen';
      name: string;
      description: string;
      price: number;
    }> = [
      { category: 'Tragos', station: 'bar', name: 'Fernet con Coca 500ml', description: 'Fernet Branca + Coca-Cola + hielo', price: 4500 },
      { category: 'Tragos', station: 'bar', name: 'Gin Tonic Clásico', description: 'Gin Beefeater + tónica + limón', price: 5200 },
      { category: 'Tragos', station: 'bar', name: 'Aperol Spritz', description: 'Aperol + espumante + soda + naranja', price: 5500 },
      { category: 'Tragos', station: 'bar', name: 'Campari con Naranja', description: 'Campari + jugo de naranja natural', price: 4200 },
      { category: 'Tragos', station: 'bar', name: 'Mojito Clásico', description: 'Ron blanco + menta fresca + lima', price: 4900 },
      { category: 'Bebidas', station: 'bar', name: 'Cerveza IPA Pinta', description: 'Artesanal tirada 500ml', price: 3800 },
      { category: 'Bebidas', station: 'bar', name: 'Gaseosa 500ml', description: 'Línea Coca-Cola / Sprite / Fanta', price: 2200 },
      { category: 'Bebidas', station: 'bar', name: 'Agua sin Gas 500ml', description: 'Agua mineral bien fría', price: 1800 },
      { category: 'Comidas', station: 'kitchen', name: 'Hamburguesa Clásica', description: 'Medallón de carne, cheddar, lechuga y tomate, con papas', price: 8500 },
      { category: 'Comidas', station: 'kitchen', name: 'Papas con Cheddar', description: 'Papas fritas con cheddar y panceta', price: 5200 },
      { category: 'Comidas', station: 'kitchen', name: 'Picada para 2', description: 'Fiambres, quesos, aceitunas y pan', price: 12000 },
      { category: 'Comidas', station: 'kitchen', name: 'Empanadas x3', description: 'Carne cortada a cuchillo', price: 4800 },
    ];
    await prisma.product.createMany({
      data: products.map(({ category, ...product }) => ({
        ...product,
        tenantId: tenant.id,
        categoryId: categoryIds[category]!,
        isAvailable: true,
      })),
    });
  }

  console.log(`Seed complete for tenant #${tenant.id} (${tenant.businessName}). Default PIN: 123456`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
