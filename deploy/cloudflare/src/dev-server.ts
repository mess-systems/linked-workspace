// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Local run of the demo Worker with the ProcessBackend: the real router, the
 * real SQLite ledger, a local Siteverify server and one real workspace server
 * process per session. No Cloudflare account is touched.
 *
 *   bun deploy/cloudflare/src/dev-server.ts            # http://127.0.0.1:8787/
 *   LW_DEMO_PORT=8200 bun deploy/cloudflare/src/dev-server.ts
 *
 * The start page pre-fills the check token "test-token" (accepted by the local
 * Siteverify), so the flow can be tried without a Turnstile widget.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { connect, type Socket } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRouter, type DemoConfig, type Router } from './core/router.js';
import { AdmissionLedger } from './core/ledger.js';
import { LedgerAdmission } from './core/admission-port.js';
import { InMemoryBurstLimiter, SiteverifyClient } from './core/turnstile.js';
import { ProcessBackend } from './core/backend.js';
import { openSqlite } from './core/sql.js';
import { systemClock, fixedClock } from './core/clock.js';
import { limitsFromVars } from './core/limits.js';
import { COOKIE_NAME, checkCookieValue, makeMcpToken, parseCookie } from './core/tokens.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../..');

const PORT = Number(process.env.LW_DEMO_PORT ?? 8787);
const SITEVERIFY_PORT = Number(process.env.LW_DEMO_SITEVERIFY_PORT ?? 8788);
const DEMO_HOST = process.env.DEMO_HOST ?? 'demo.example.com';
const MCP_BASE_URL = process.env.MCP_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const TEST_TOKEN = 'test-token';

const limits = limitsFromVars(process.env as Record<string, string | undefined>);
const config: DemoConfig = {
  limits,
  demoPaused: process.env.DEMO_PAUSED === '1',
  turnstileSecret: process.env.TURNSTILE_SECRET ?? 'dev-turnstile-secret',
  sessionKey: process.env.SESSION_KEY ?? 'dev-session-key-0123456789abcdef',
  turnstileSiteKey: process.env.TURNSTILE_SITE_KEY ?? 'dev-site-key',
  demoHost: DEMO_HOST,
  mcpBaseUrl: MCP_BASE_URL,
  sourceRef: process.env.SOURCE_REF ?? spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).stdout.trim() ?? 'dev',
};

const clock = process.env.LW_DEMO_FIXED_TIME ? fixedClock(Number(process.env.LW_DEMO_FIXED_TIME)) : systemClock;

const dbFile = join(mkdtempSync(join(tmpdir(), 'lw-demo-dev-')), 'admission.db');
const ledger = new AdmissionLedger(await openSqlite(dbFile), clock, limits);
ledger.init();
const admission = new LedgerAdmission(ledger);

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') srv.close(() => resolve(addr.port));
      else reject(new Error('no port'));
    });
  });
}

const backend = new ProcessBackend({
  repoRoot,
  demoWorkspaceDir: join(repoRoot, 'tools/fixtures/demo-workspace'),
  freePort,
});

// Local Siteverify: implements the documented request (secret, response,
// remoteip) and response (success, error-codes, hostname).
const siteverify = createServer((req: IncomingMessage, res: ServerResponse) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const params = new URLSearchParams(body);
    const secret = params.get('secret') ?? '';
    const response = params.get('response') ?? '';
    if (secret !== config.turnstileSecret) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ success: false, 'error-codes': ['invalid-secret'] }));
      return;
    }
    if (response === TEST_TOKEN) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ success: true, hostname: DEMO_HOST, challenge_ts: new Date().toISOString() }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }));
  });
});

const router: Router = createRouter({
  config,
  clock,
  admission,
  verifier: new SiteverifyClient(config.turnstileSecret, `http://127.0.0.1:${SITEVERIFY_PORT}/turnstile/v0/siteverify`),
  burst: new InMemoryBurstLimiter(limits.START_BURST_PER_MINUTE),
  sessions: backend,
  testToken: TEST_TOKEN,
});

const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  void (async () => {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(`http://127.0.0.1:${PORT}${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      ...(hasBody ? { body: req, duplex: 'half' } : {}),
    } as RequestInit);
    const response = await router(request);
    const headers: Record<string, string> = {};
    response.headers.forEach((v, k) => (headers[k] = v));
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  })().catch((err) => {
    console.error('[lw-demo-dev] request failed', err);
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code: 'INTERNAL', message: 'Internal server error' }));
  });
});

// WebSocket proxy: the editor's Yjs socket is piped to the session's server.
server.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
  void (async () => {
    const cookie = parseCookie(req.headers.cookie ?? null, COOKIE_NAME);
    if (!cookie) {
      socket.destroy();
      return;
    }
    const check = await checkCookieValue(cookie, config.sessionKey, clock.now());
    if (!check.ok) {
      socket.destroy();
      return;
    }
    if ((await admission.touch(check.id, clock.now())) !== 'active') {
      socket.destroy();
      return;
    }
    if (!router.handles.has(check.id)) {
      const handle = await backend.create(check.id, {
        mcpUrl: `${config.mcpBaseUrl}/mcp/${await makeMcpToken(check.id, config.sessionKey)}`,
        sourceRef: config.sourceRef,
        demoHost: config.demoHost,
        deadline: check.expires,
      });
      router.handles.set(check.id, handle);
    }
    const port = backend.portOf(check.id);
    if (!port) {
      socket.destroy();
      return;
    }
    const upstream = connect(port, '127.0.0.1');
    upstream.on('connect', () => {
      const lines = Object.entries(req.headers).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
      upstream.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${lines.join('\r\n')}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  })().catch(() => socket.destroy());
});

siteverify.listen(SITEVERIFY_PORT, '127.0.0.1', () => {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[lw-demo-dev] demo worker: http://127.0.0.1:${PORT}/`);
    console.log(`[lw-demo-dev] local siteverify: http://127.0.0.1:${SITEVERIFY_PORT}/turnstile/v0/siteverify`);
    console.log(`[lw-demo-dev] check token for local runs: ${TEST_TOKEN}`);
  });
});

process.on('SIGTERM', () => {
  void backend.destroyAll().finally(() => process.exit(0));
});
process.on('SIGINT', () => {
  void backend.destroyAll().finally(() => process.exit(0));
});
