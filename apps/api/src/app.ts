import cors from 'cors';
import express, { type Express } from 'express';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { toNodeHandler } from 'better-auth/node';
import { env } from './config/env.js';
import { swaggerSpec } from './config/swagger.js';
import { auth } from './infrastructure/auth/better-auth.js';
import { errorHandler } from './presentation/middlewares/error-handler.js';
import { apiLimiter, authLimiter } from './presentation/middlewares/rate-limiter.js';
import { resolveTenant } from './presentation/middlewares/tenant-context.js';
import { barsRouter } from './presentation/routes/bars.routes.js';
import { cashShiftsRouter } from './presentation/routes/cash-shifts.routes.js';
import { drinksRouter } from './presentation/routes/drinks.routes.js';
import { healthRouter } from './presentation/routes/health.routes.js';
import { ordersRouter } from './presentation/routes/orders.routes.js';
import { profilesRouter } from './presentation/routes/profiles.routes.js';
import { tenantsRouter } from './presentation/routes/tenants.routes.js';

export function createApp(): Express {
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    }),
  );

  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  // Better Auth handler must be mounted before express.json()
  app.all('/api/auth/*splat', authLimiter, toNodeHandler(auth));

  app.use(express.json());
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.use(healthRouter);

  app.use('/api/tenants', apiLimiter, tenantsRouter);
  app.use('/api', apiLimiter, resolveTenant);
  app.use('/api/profiles', profilesRouter);
  app.use('/api/bars', barsRouter);
  app.use('/api/drinks', drinksRouter);
  app.use('/api/cash-shifts', cashShiftsRouter);
  app.use('/api/orders', ordersRouter);

  app.use(errorHandler);

  return app;
}
