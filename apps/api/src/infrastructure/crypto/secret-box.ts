import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';

/** Parses a base64 AES-256 key; throws unless it is exactly 32 bytes. */
export function parseCredentialsKey(base64: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== 32) throw new Error('Credentials key must be base64 of exactly 32 bytes');
  return key;
}

/** Encrypts to `v1:<iv>:<tag>:<ciphertext>` (base64 parts) with a fresh random 12-byte IV. */
export function encryptSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

/** Decrypts a value from {@link encryptSecret}; throws if it was tampered with or the key is wrong. */
export function decryptSecret(boxed: string, key: Buffer): string {
  const parts = boxed.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('Unsupported secret format');
  const [, iv, tag, data] = parts as [string, string, string, string];
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
