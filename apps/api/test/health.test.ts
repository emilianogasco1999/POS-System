import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('GET /healthz', () => {
  it('reports the service as healthy', async () => {
    const res = await request(createApp()).get('/healthz');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: '@tano/api' });
  });
});
