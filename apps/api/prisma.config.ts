import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'prisma/config';

// Same resolution order as src/config/env.ts: repository root .env, then a local override.
// Prisma skips its own .env loading when a config file exists.
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ override: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
});
