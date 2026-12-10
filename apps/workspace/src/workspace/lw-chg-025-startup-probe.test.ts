// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-025 AC-6: with POLICY_MODE=opa, a decision URL that does not answer
 * with a decision object makes /ready report not-ready with the cause, while
 * a well-formed decision endpoint keeps /ready at 200. Spawns the real server
 * process with a stub OPA endpoint.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const CHANGE = 'lw-chg-025-save-ux-and-layer-kind-policy';
const here = dirname(fileURLToPath(import.meta.url));
const MAIN = join(here, '../main.ts');

async function startStub(mode: 'ok' | 'notfound'): Promise<{ server: Server; url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    if (mode === 'ok') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: true }));
    } else {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{"error":"not found"}');
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return {
    server,
    url: `http://127.0.0.1:${port}/v1/data/arch/diagram/allow`,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

async function startApp(opaUrl: string, port: number, dataDir: string): Promise<{ proc: ChildProcess; stop: () => Promise<void> }> {
  const proc = spawn('bun', [MAIN], {
    env: {
      ...process.env,
      LD_LIBRARY_PATH: '',
      PORT: String(port),
      DATA_DIR: dataDir,
      PERSISTENCE_DIR: join(dataDir, '.yjs'),
      POLICY_MODE: 'opa',
      OPA_ALLOW_URL: opaUrl,
      OPA_TIMEOUT_MS: '1000',
      OPA_FAIL_OPEN: '0',
      OPA_CACHE_TTL_MS: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return {
    proc,
    stop: () =>
      new Promise<void>((r) => {
        proc.on('exit', () => r());
        proc.kill('SIGTERM');
        setTimeout(() => {
          proc.kill('SIGKILL');
          r();
        }, 5000);
      }),
  };
}

async function waitReady(port: number, timeoutMs = 20000): Promise<{ status: number; body: unknown }> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/ready`);
      return { status: res.status, body: await res.json() };
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('server did not start');
}

describe(`${CHANGE} AC-6 startup OPA probe`, () => {
  it(`[${CHANGE}/AC-6] a decision URL that answers 404 makes /ready not-ready with the policy cause`, async () => {
    const stub = await startStub('notfound');
    const dir = await mkdtemp(join(tmpdir(), 'lw-025-probe-bad-'));
    const port = 18600 + Math.floor(Math.random() * 200);
    const app = await startApp(stub.url, port, dir);
    try {
      const ready = await waitReady(port);
      expect(ready.status).toBe(503);
      const body = ready.body as { status: string; cause?: string; detail?: string };
      expect(body.status).toBe('not-ready');
      expect(body.cause).toBe('policy');
      expect(body.detail).toContain('HTTP 404');
    } finally {
      await app.stop();
      await stub.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30000);

  it(`[${CHANGE}/AC-6] a well-formed decision endpoint keeps /ready at 200`, async () => {
    const stub = await startStub('ok');
    const dir = await mkdtemp(join(tmpdir(), 'lw-025-probe-ok-'));
    const port = 18800 + Math.floor(Math.random() * 200);
    const app = await startApp(stub.url, port, dir);
    try {
      const ready = await waitReady(port);
      expect(ready.status).toBe(200);
    } finally {
      await app.stop();
      await stub.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30000);
});
