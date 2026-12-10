import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Tests run against the shared package sources, no build step needed.
    alias: {
      '@tano/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      // Integration tests use a dedicated database; override TEST_DATABASE_URL when needed.
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/tano_test?schema=public',
      BETTER_AUTH_SECRET: 'test-secret-at-least-16-chars',
      BETTER_AUTH_URL: 'http://localhost:4000',
      CORS_ORIGIN: 'http://localhost:3000',
    },
  },
});
