import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../database/prisma.client.js';

/** Shorter than a business session (30 days): it is a high-privilege account used from a desk, so a stolen cookie expires soon. */
export const PLATFORM_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface ActivePlatformSession {
  id: number;
  adminId: number;
}

/** Only the SHA-256 of the token is stored, so a database leak does not expose live sessions. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createPlatformSession(adminId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await prisma.platformSession.create({
    data: { tokenHash: hashToken(token), adminId, expiresAt: new Date(Date.now() + PLATFORM_SESSION_TTL_MS) },
  });
  return token;
}

/** Returns the session for a token, or null when it does not exist, has expired or its admin is inactive. */
export async function findPlatformSession(token: string): Promise<ActivePlatformSession | null> {
  const session = await prisma.platformSession.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, adminId: true, expiresAt: true, admin: { select: { isActive: true } } },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.platformSession.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (!session.admin.isActive) return null;
  return { id: session.id, adminId: session.adminId };
}

export async function deletePlatformSession(token: string): Promise<void> {
  await prisma.platformSession.deleteMany({ where: { tokenHash: hashToken(token) } });
}
