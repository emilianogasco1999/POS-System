import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { expect } from 'vitest';
import { createApp } from '../src/app.js';
import { PASSWORD, PIN, type TenantFixture } from './helpers.js';

export interface SseServer {
  base: string;
  server: Server;
  close: () => void;
}

/** Starts the API on a random port so streams can be read with `fetch`. */
export async function startSseServer(): Promise<SseServer> {
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    base,
    server,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** Logs the tenant and an operator in over HTTP and returns the cookie header. */
export async function loginCookie(base: string, fixture: TenantFixture, profileId = fixture.profileId, pin = PIN): Promise<string> {
  const jar: string[] = [];
  const post = async (path: string, body: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: jar.join('; ') },
      body: JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) jar.push(c.split(';')[0]!);
    expect(res.status).toBe(200);
  };
  await post('/api/tenants/login', { email: fixture.email, password: PASSWORD });
  await post('/api/profiles/pin-login', { profileId, pin });
  return jar.join('; ');
}

/** Opens `GET /api/events`; `read` waits until the accumulated text satisfies a predicate. */
export async function openStream(base: string, cookie: string | null, aborts: AbortController[]) {
  const controller = new AbortController();
  aborts.push(controller);
  const res = await fetch(`${base}/api/events`, { headers: cookie ? { Cookie: cookie } : {}, signal: controller.signal });
  let buffer = '';
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  // One read stays pending across calls: a timed-out call must not leave an orphan read that swallows the next chunk.
  let pending: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
  const read = async (until: (text: string) => boolean, ms = 3000) => {
    const deadline = Date.now() + ms;
    while (!until(buffer)) {
      if (!reader || Date.now() > deadline) throw new Error(`timeout; got: ${JSON.stringify(buffer)}`);
      pending ??= reader.read();
      const chunk = await Promise.race([pending, new Promise<null>((r) => setTimeout(() => r(null), 200))]);
      if (chunk) {
        pending = null;
        if (!chunk.done) buffer += decoder.decode(chunk.value);
      }
    }
    return buffer;
  };
  /** Resolves 'closed' when the server ends the stream, 'still open' otherwise. */
  const closedWithin = async (ms: number) =>
    Promise.race([
      (async () => {
        for (;;) {
          pending ??= reader!.read();
          const chunk = await pending;
          pending = null;
          if (chunk.done) return 'closed';
        }
      })(),
      new Promise<string>((r) => setTimeout(() => r('still open'), ms)),
    ]);
  /** Asserts that no event of `type` shows up in the next `ms` milliseconds. */
  const expectNo = async (type: string, ms = 600) => {
    await expect(read((t) => t.includes(`event: ${type}`), ms)).rejects.toThrow('timeout');
  };
  return { res, read, controller, closedWithin, expectNo };
}
