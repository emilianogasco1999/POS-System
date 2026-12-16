import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('GET /healthz and /api/healthz', () => {
  it('reports the service as healthy on /healthz', async () => {
    const res = await request(createApp()).get('/healthz');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: '@tano/api' });
  });

  it('reports the service as healthy on /api/healthz for path-prefixed proxies', async () => {
    const res = await request(createApp()).get('/api/healthz');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: '@tano/api' });
  });
});
