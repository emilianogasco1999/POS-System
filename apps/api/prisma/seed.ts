import path from 'node:path';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ override: true });

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('admin1234', 10);
  const pinHash = await bcrypt.hash('123456', 10);

  const tenant = await prisma.tenant.upsert({
    where: { email: 'demo@novapos.local' },
    update: {},
    create: {
      businessName: 'NovaPOS Bar Demo',
      email: 'demo@novapos.local',
      passwordHash,
      subscriptionStatus: 'active',
      maxBars: 6,
    },
  });

  const existingProfiles = await prisma.profile.count({ where: { tenantId: tenant.id } });
  if (existingProfiles === 0) {
    await prisma.profile.createMany({
      data: [
        { tenantId: tenant.id, name: 'Broicad', role: 'admin', pinHash },
        { tenantId: tenant.id, name: 'Leonardo', role: 'barra', pinHash },
        { tenantId: tenant.id, name: 'Alexa', role: 'barra', pinHash },
      ],
    });
  }

  for (const name of ['Barra Principal', 'Barra VIP', 'Barra Terraza']) {
    await prisma.bar.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      update: {},
      create: { tenantId: tenant.id, name, isActive: true },
    });
  }

  const existingDrinks = await prisma.drink.count({ where: { tenantId: tenant.id } });
  if (existingDrinks === 0) {
    await prisma.drink.createMany({
      data: [
        {
          tenantId: tenant.id,
          name: 'Fernet con Coca 500ml',
          description: 'Fernet Branca + Coca-Cola + hielo',
          price: 4500,
          isAvailable: true,
        },
        {
          tenantId: tenant.id,
          name: 'Gin Tonic Clásico',
          description: 'Gin Beefeater + tónica + limón',
          price: 5200,
          isAvailable: true,
        },
        {
          tenantId: tenant.id,
          name: 'Cerveza IPA Pinta',
          description: 'Artesanal tirada 500ml',
          price: 3800,
          isAvailable: true,
        },
        {
          tenantId: tenant.id,
          name: 'Aperol Spritz',
          description: 'Aperol + espumante + soda + naranja',
          price: 5500,
          isAvailable: true,
        },
        {
          tenantId: tenant.id,
          name: 'Campari con Naranja',
          description: 'Campari + jugo de naranja natural',
          price: 4200,
          isAvailable: true,
        },
        {
          tenantId: tenant.id,
          name: 'Mojito Clásico',
          description: 'Ron blanco + menta fresca + lima',
          price: 4900,
          isAvailable: true,
        },
        {
          tenantId: tenant.id,
          name: 'Gaseosa 500ml',
          description: 'Línea Coca-Cola / Sprite / Fanta',
          price: 2200,
          isAvailable: true,
        },
        {
          tenantId: tenant.id,
          name: 'Agua sin Gas 500ml',
          description: 'Agua mineral bien fría',
          price: 1800,
          isAvailable: true,
        },
      ],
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
