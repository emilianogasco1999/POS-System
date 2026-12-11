import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, parseCredentialsKey } from '../src/infrastructure/crypto/secret-box.js';

const key = randomBytes(32);

describe('secret-box (AES-256-GCM)', () => {
  it('roundtrips a secret', () => {
    const boxed = encryptSecret('APP_USR-123-secret', key);
    expect(boxed.startsWith('v1:')).toBe(true);
    expect(boxed).not.toContain('APP_USR-123-secret');
    expect(decryptSecret(boxed, key)).toBe('APP_USR-123-secret');
  });

  it('uses a different IV on every call', () => {
    const a = encryptSecret('same', key);
    const b = encryptSecret('same', key);
    expect(a).not.toBe(b);
    expect(a.split(':')[1]).not.toBe(b.split(':')[1]);
  });

  it('throws when the ciphertext is tampered with', () => {
    const [v, iv, tag, data] = encryptSecret('hello world', key).split(':');
    const flipped = Buffer.from(data!, 'base64');
    flipped[0] = flipped[0]! ^ 0xff;
    expect(() => decryptSecret([v, iv, tag, flipped.toString('base64')].join(':'), key)).toThrow();
  });

  it('throws with the wrong key or an unknown version', () => {
    const boxed = encryptSecret('hello', key);
    expect(() => decryptSecret(boxed, randomBytes(32))).toThrow();
    expect(() => decryptSecret(boxed.replace('v1:', 'v9:'), key)).toThrow();
    expect(() => decryptSecret('garbage', key)).toThrow();
  });

  it('parses the credentials key: base64 of exactly 32 bytes', () => {
    expect(parseCredentialsKey(key.toString('base64'))).toEqual(key);
    expect(() => parseCredentialsKey(randomBytes(16).toString('base64'))).toThrow();
  });
});
