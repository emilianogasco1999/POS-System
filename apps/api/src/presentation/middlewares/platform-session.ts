import type { NextFunction, Request, Response } from 'express';
import { env, resolveCookieSecure } from '../../config/env.js';
import { PLATFORM_SESSION_TTL_MS, findPlatformSession } from '../../infrastructure/auth/platform-session-store.js';
import { AppError } from './error-handler.js';

export const PLATFORM_COOKIE = 'tano_platform';

declare global {
  namespace Express {
    interface Request {
      /** Platform admin of the current session. Never set by business sessions. */
      platformAdminId: number;
    }
  }
}

export function readPlatformToken(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== PLATFORM_COOKIE) continue;
    try {
      return decodeURIComponent(rest.join('='));
    } catch {
      return null;
    }
  }
  return null;
}

export function setPlatformCookie(res: Response, token: string, secure = resolveCookieSecure(env)): void {
  res.cookie(PLATFORM_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: PLATFORM_SESSION_TTL_MS,
  });
}

export function clearPlatformCookie(res: Response): void {
  res.clearCookie(PLATFORM_COOKIE, { path: '/' });
}

/** Requires a platform admin session. A business session never satisfies it. */
export async function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = readPlatformToken(req);
  const session = token ? await findPlatformSession(token) : null;
  if (!session) throw new AppError(401, 'Platform authentication required', 'PLATFORM_SESSION_REQUIRED');
  req.platformAdminId = session.adminId;
  next();
}
