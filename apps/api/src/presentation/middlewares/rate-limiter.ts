import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

const API_LIMIT_MESSAGE = { error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' };

/**
 * Flood guard for everything behind a business session, per IP and before the session lookup. It is generous on
 * purpose: every device of a bar shares one IP and the screens poll (pending web orders, tables, kitchen), so the
 * real cap is the per-session one below.
 */
export const apiIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
  message: API_LIMIT_MESSAGE,
});

/** Per business session (one per device), after `requireSession`: ~66 requests a minute, well above polling. */
export const sessionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: API_LIMIT_MESSAGE,
  keyGenerator: (req: Request) =>
    req.sessionId ? `session:${req.sessionId}` : `ip:${ipKeyGenerator(req.ip ?? '')}`,
});

/** Platform (superadmin) routes, with a counter of their own so bar and public-menu traffic never starves the panel. */
export const platformApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: API_LIMIT_MESSAGE,
});

const AUTH_LIMIT_MESSAGE = { error: 'Too many authentication attempts. Please try again later.', code: 'RATE_LIMITED' };

/** 15 failed attempts per 15 minutes. Each call has its own counter, so one login form never blocks another. */
function createAuthLimiter(keyGenerator?: (req: Request) => string) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: AUTH_LIMIT_MESSAGE,
    ...(keyGenerator ? { keyGenerator } : {}),
  });
}

/** Business login (email and password), per IP. */
export const authLimiter = createAuthLimiter();

/** Superadmin login, per IP, separate from the business login. */
export const platformLoginLimiter = createAuthLimiter();

/**
 * Operator PIN login and supervisor PIN, per device (business session), not per IP: every device of a bar
 * usually shares one IP, so a waiter's typos must not lock the other devices out. Brute force on a single
 * profile is already stopped by its own lockout after 5 failures (pin-verifier.ts).
 */
export const pinLimiter = createAuthLimiter((req) =>
  req.sessionId ? `session:${req.sessionId}` : `ip:${ipKeyGenerator(req.ip ?? '')}`,
);

/** Mercado Pago notifications: a generous per-IP cap (it retries), but never unbounded on a public route. */
export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' },
});

/** Per-IP cap for public web order creation (stricter than apiLimiter; menu reads are unaffected). */
export function createPublicOrderLimiter(max = 20) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many orders. Please try again later.', code: 'RATE_LIMITED' },
  });
}

export const publicOrderLimiter = createPublicOrderLimiter();

/** Landing contact form: each request sends an email, so keep it tight per IP. */
export function createContactLimiter(max = 10) {
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' },
  });
}

export const contactLimiter = createContactLimiter();
