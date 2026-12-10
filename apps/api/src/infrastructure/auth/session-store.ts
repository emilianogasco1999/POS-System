import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../database/prisma.client.js';

/** How long a device stays linked to a business without logging in again. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface ActiveSession {
  id: number;
  tenantId: number;
  profileId: number | null;
}

/** Only the SHA-256 of the token is stored, so a database leak does not expose live sessions. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(tenantId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await prisma.session.create({
    data: { tokenHash: hashToken(token), tenantId, expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
  });
  return token;
}

/** Returns the session for a token, or null when it does not exist or has expired. */
export async function findSession(token: string): Promise<ActiveSession | null> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, tenantId: true, profileId: true, expiresAt: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return { id: session.id, tenantId: session.tenantId, profileId: session.profileId };
}

export async function setSessionProfile(sessionId: number, profileId: number | null): Promise<void> {
  await prisma.session.update({ where: { id: sessionId }, data: { profileId } });
}

export async function deleteSession(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}
