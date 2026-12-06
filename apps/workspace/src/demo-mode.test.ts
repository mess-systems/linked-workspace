// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-019-public-demo-cloudflare: server demo mode. AC-13 (agent routes answer
// not found even with AGENT_* set) runs against the real server process; AC-15
// (config part) checks that DEMO_MODE=1 without a valid SOURCE_REF stops startup.
import { describe, expect, it, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { loadServerConfig } from './config.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..');

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        reject(new Error('no port'));
      }
    });
  });
}

type RunningServer = { port: number; base: string; dataDir: string; proc: ChildProcess };

const running: RunningServer[] = [];

afterEach(() => {
  for (const s of running.splice(0)) {
    s.proc.kill('SIGTERM');
    rmSync(s.dataDir, { recursive: true, force: true });
  }
});

async function startDemoServer(env: Record<string, string>): Promise<RunningServer> {
  const port = await freePort();
  const dataDir = mkdtempSync(join(tmpdir(), 'lw-demo-mode-'));
  cpSync(join(repoRoot, 'tools/fixtures/demo-workspace'), dataDir, { recursive: true });
  // Same as playwright.config.ts: the app runs under bun with a clean LD_LIBRARY_PATH.
  const proc = spawn('bun', [join(repoRoot, 'apps/workspace/src/main.ts')], {
    env: {
      ...process.env,
      LD_LIBRARY_PATH: '/usr/lib:/lib',
      PORT: String(port),
      DATA_DIR: dataDir,
      LINKED_WORKSPACE_REPO_ROOT: repoRoot,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let childOut = '';
  proc.stdout?.on('data', (d) => (childOut += String(d)));
  proc.stderr?.on('data', (d) => (childOut += String(d)));
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      const res = await fetch(`${base}/ready`);
      if (res.ok) break;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) {
      throw new Error(`demo server did not become ready (exit=${proc.exitCode}): ${childOut.slice(-2000)}`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  const srv = { port, base, dataDir, proc };
  running.push(srv);
  return srv;
}

describe('lw-chg-019-public-demo-cloudflare demo mode', () => {
  it('[lw-chg-019-public-demo-cloudflare/AC-13] agent routes answer not found in demo mode even when AGENT_* is set', async () => {
    const srv = await startDemoServer({
      DEMO_MODE: '1',
      SOURCE_REF: '0123456789abcdef0123456789abcdef01234567',
      AGENT_BASE_URL: 'http://127.0.0.1:9/v1',
      AGENT_API_KEY: 'test-key',
      AGENT_MODEL: 'mock-model',
    });
    const ws = await (await fetch(`${srv.base}/api/workspace`)).json() as Record<string, unknown>;
    expect(ws.demoMode).toBe(true);
    expect(ws.agentEnabled).toBe(false);

    const get = await fetch(`${srv.base}/api/settings/agent`);
    expect(get.status).toBe(404);
    expect((await get.json()).code).toBe('NOT_FOUND');

    const put = await fetch(`${srv.base}/api/settings/agent`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(put.status).toBe(404);
    expect((await put.json()).code).toBe('NOT_FOUND');

    const test = await fetch(`${srv.base}/api/settings/agent/test`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(test.status).toBe(404);

    const diagram = await fetch(`${srv.base}/api/agent/diagram`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'hi' }) });
    expect(diagram.status).toBe(404);
    expect((await diagram.json()).code).toBe('NOT_FOUND');
  }, 60_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-13] agent routes work normally when DEMO_MODE is off', async () => {
    const srv = await startDemoServer({});
    const get = await fetch(`${srv.base}/api/settings/agent`);
    // no-auth allow-all: the route exists (200 or 403 from the role gate), not 404
    expect(get.status).not.toBe(404);
  }, 60_000);

  it('[lw-chg-019-public-demo-cloudflare/AC-15] DEMO_MODE=1 without SOURCE_REF stops the process before it accepts connections', () => {
    expect(() => loadServerConfig({ DEMO_MODE: '1' })).toThrow(/SOURCE_REF/);
    expect(() => loadServerConfig({ DEMO_MODE: '1', SOURCE_REF: 'not a ref!' })).toThrow(/SOURCE_REF/);
    expect(() => loadServerConfig({ DEMO_MODE: '1', SOURCE_REF: '' })).toThrow(/SOURCE_REF/);
  });

  it('[lw-chg-019-public-demo-cloudflare/AC-15] DEMO_MODE=1 accepts a commit id or a release tag as SOURCE_REF', () => {
    const short = loadServerConfig({ DEMO_MODE: '1', SOURCE_REF: '6532d72' });
    expect(short.DEMO_MODE).toBe('1');
    expect(short.SOURCE_REF).toBe('6532d72');
    const full = loadServerConfig({ DEMO_MODE: '1', SOURCE_REF: '0123456789abcdef0123456789abcdef01234567' });
    expect(full.SOURCE_REF).toMatch(/^[0-9a-f]{40}$/);
    const tag = loadServerConfig({ DEMO_MODE: '1', SOURCE_REF: 'v0.2.0' });
    expect(tag.SOURCE_REF).toBe('v0.2.0');
    const off = loadServerConfig({});
    expect(off.DEMO_MODE).toBe('0');
  });
});
