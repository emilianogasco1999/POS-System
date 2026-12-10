import swaggerJsdoc from 'swagger-jsdoc';
import { env } from './env.js';

export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'NovaPOS API',
      version: '1.0.0',
      description: 'Multi-tenant Bar POS REST API',
    },
    servers: [
      {
        url: `http://localhost:${env.PORT}`,
        description: 'Local development server',
      },
    ],
  },
  apis: ['./src/presentation/routes/*.ts', './dist/presentation/routes/*.js'],
});
