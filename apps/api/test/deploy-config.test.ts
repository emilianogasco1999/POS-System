import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { envSchema, resolveCookieSecure } from '../src/config/env.js';
import { setPlatformCookie } from '../src/presentation/middlewares/platform-session.js';
import { setSessionCookie } from '../src/presentation/middlewares/session.js';

describe('Deployment environment schema (TRUST_PROXY & COOKIE_SECURE)', () => {
  const baseEnv = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/pos_system',
  };

  it('defaults TRUST_PROXY to 0 and leaves COOKIE_SECURE undefined when omitted', () => {
    const parsed = envSchema.parse(baseEnv);

    expect(parsed.TRUST_PROXY).toBe(0);
    expect(parsed.COOKIE_SECURE).toBeUndefined();
    expect(resolveCookieSecure({ NODE_ENV: 'production', COOKIE_SECURE: parsed.COOKIE_SECURE })).toBe(true);
    expect(resolveCookieSecure({ NODE_ENV: 'development', COOKIE_SECURE: parsed.COOKIE_SECURE })).toBe(false);
  });

  it('parses TRUST_PROXY hops and explicit COOKIE_SECURE="false" without Boolean("false") coercion bugs', () => {
    const parsed = envSchema.parse({
      ...baseEnv,
      NODE_ENV: 'production',
      TRUST_PROXY: '1',
      COOKIE_SECURE: 'false',
    });

    expect(parsed.TRUST_PROXY).toBe(1);
    expect(parsed.COOKIE_SECURE).toBe(false);
    expect(resolveCookieSecure(parsed)).toBe(false);
  });

  it('rejects negative TRUST_PROXY values', () => {
    const result = envSchema.safeParse({
      ...baseEnv,
      TRUST_PROXY: '-1',
    });

    expect(result.success).toBe(false);
  });
});

describe('Cookie Secure attribute resolution for sslip.io HTTP fallback vs HTTPS', () => {
  function captureCookies(secureOverride?: boolean) {
    const probe = express();
    probe.get('/cookies', (_req, res) => {
      setSessionCookie(res, 'biz-token', secureOverride);
      setPlatformCookie(res, 'plat-token', secureOverride);
      res.status(204).end();
    });
    return probe;
  }

  it('marks both session and platform cookies Secure when secure is true', async () => {
    const res = await request(captureCookies(true)).get('/cookies');
    const cookies = res.headers['set-cookie'] as unknown as string[];

    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toContain('tano_session=biz-token');
    expect(cookies[0]).toContain('Secure');
    expect(cookies[1]).toContain('tano_platform=plat-token');
    expect(cookies[1]).toContain('Secure');
  });

  it('omits Secure on both cookies when explicitly disabled for HTTP-only sslip.io', async () => {
    const res = await request(captureCookies(false)).get('/cookies');
    const cookies = res.headers['set-cookie'] as unknown as string[];

    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toContain('tano_session=biz-token');
    expect(cookies[0]).not.toContain('Secure');
    expect(cookies[1]).toContain('tano_platform=plat-token');
    expect(cookies[1]).not.toContain('Secure');
  });
});

describe('createApp reverse-proxy and multi-origin CORS configuration', () => {
  it('enables Express trust proxy only when trustProxy > 0', () => {
    const defaultApp = createApp({ trustProxy: 0 });
    const proxiedApp = createApp({ trustProxy: 1 });

    expect(defaultApp.get('trust proxy')).toBeFalsy();
    expect(proxiedApp.get('trust proxy')).toBe(1);
  });

  it('accepts X-Forwarded-For behind a reverse proxy without rate-limiter validation errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const proxiedApp = createApp({ trustProxy: 1 });
      const res = await request(proxiedApp)
        .get('/api/public/menu/non-existent-bar')
        .set('X-Forwarded-For', '203.0.113.42');

      expect(res.status).toBe(404);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('supports comma-separated CORS_ORIGIN entries while preserving single-origin behavior', async () => {
    const singleOriginApp = createApp({ corsOrigin: 'http://localhost:3000' });
    const singleAllowed = await request(singleOriginApp).get('/healthz').set('Origin', 'http://localhost:3000');
    expect(singleAllowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const app = createApp({
      corsOrigin: 'http://tano-qa.198.51.100.10.sslip.io, https://tano-qa.198.51.100.10.sslip.io',
    });

    const allowedHttp = await request(app)
      .get('/api/healthz')
      .set('Origin', 'http://tano-qa.198.51.100.10.sslip.io');
    expect(allowedHttp.headers['access-control-allow-origin']).toBe('http://tano-qa.198.51.100.10.sslip.io');

    const allowedHttps = await request(app)
      .get('/api/healthz')
      .set('Origin', 'https://tano-qa.198.51.100.10.sslip.io');
    expect(allowedHttps.headers['access-control-allow-origin']).toBe('https://tano-qa.198.51.100.10.sslip.io');

    const disallowed = await request(app).get('/api/healthz').set('Origin', 'https://evil.example.com');
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });
});
