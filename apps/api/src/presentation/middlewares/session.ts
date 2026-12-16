import type { NextFunction, Request, Response } from 'express';
import type { Permission } from '@tano/shared';
import { env, resolveCookieSecure } from '../../config/env.js';
import { SESSION_TTL_MS, findSession } from '../../infrastructure/auth/session-store.js';
import { AppError } from './error-handler.js';

export const SESSION_COOKIE = 'tano_session';

declare global {
  namespace Express {
    interface Request {
      /** Business of the current session. Never taken from headers or body. */
      tenantId: number;
      sessionId: number;
      /** Operator attached by the PIN login, if any. */
      profileId: number | null;
      operatorRole: { id: number; name: string } | null;
      isSystemAdmin: boolean;
      operatorPermissions: Set<Permission>;
      /** Supervisor profile ID when a sensitive action was authorized by PIN override. */
      authorizedById: number | null;
    }
  }
}

export function readSessionToken(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== SESSION_COOKIE) continue;
    try {
      return decodeURIComponent(rest.join('='));
    } catch {
      return null;
    }
  }
  return null;
}

export function setSessionCookie(res: Response, token: string, secure = resolveCookieSecure(env)): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Requires a business session and exposes its tenant and operator permissions on the request. */
export async function requireSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = readSessionToken(req);
  const session = token ? await findSession(token) : null;
  if (!session || session.tenantCancelled) throw new AppError(401, 'Authentication required', 'SESSION_REQUIRED');
  req.tenantId = session.tenantId;
  req.sessionId = session.id;
  req.authorizedById = null;

  if (session.operatorUsable && session.operatorRole) {
    req.profileId = session.profileId;
    req.operatorRole = { id: session.operatorRole.id, name: session.operatorRole.name };
    req.isSystemAdmin = session.operatorRole.isSystem;
    req.operatorPermissions = new Set(session.operatorRole.permissions);
  } else {
    req.profileId = null;
    req.operatorRole = null;
    req.isSystemAdmin = false;
    req.operatorPermissions = new Set();
  }
  next();
}

/** Requires an operator logged in with PIN on top of the business session. */
export function requireOperator(req: Request, _res: Response, next: NextFunction): void {
  if (req.profileId === null) throw new AppError(401, 'Operator PIN login required', 'OPERATOR_REQUIRED');
  next();
}
