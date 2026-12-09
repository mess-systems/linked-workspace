// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test kit for the demo Worker core: the real router, the real SQLite ledger
 * (bun:sqlite), the real workspace server per session (ProcessBackend), a local
 * Siteverify server that implements the documented request/response, and an
 * injected clock so idle, deadline and month rollover run in seconds.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouter, type DemoConfig, type Router } from './router.js';
import { AdmissionLedger } from './ledger.js';
import { LedgerAdmission, type Admission } from './admission-port.js';
import { InMemoryBurstLimiter, SiteverifyClient } from './turnstile.js';
import { ProcessBackend } from './backend.js';
import { openSqlite } from './sql.js';
import { fixedClock, type Clock } from './clock.js';
import { DEFAULT_LIMITS, type DemoLimits } from './limits.js';
import { COOKIE_NAME } from './tokens.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

export const TEST_SECRET = 'test-turnstile-secret';
export const TEST_SESSION_KEY = 'test-session-key-0123456789abcdef0123456789abcdef';
export const TEST_HOST = 'demo.example.com';
export const GOOD_TOKEN = 'good-token';
export const START_TIME = Date.UTC(2026, 11, 6, 12, 0, 0); // 2026-12-06T12:00:00Z

export interface HarnessOptions {
  limits?: Partial<DemoLimits>;
  turnstileSecret?: string;
  sessionKey?: string;
  demoHost?: string;
  mcpBaseUrl?: string;
  sourceRef?: string;
  dbFile?: string;
  clock?: Clock;
}

export interface Harness {
  router: Router;
  clock: Clock & { set(ms: number): void };
  ledger: AdmissionLedger;
  admission: Admission;
  backend: ProcessBackend;
  config: DemoConfig;
  dbFile: string;
  siteverifyPort: number;
  /** POST /start with a token; returns the response and the parsed cookie. */
  start(ip?: string, token?: string): Promise<{ res: Response; cookie: string; setCookie: string; sessionId: string }>;
  /** GET with a session cookie. */
  get(path: string, cookie: string): Promise<Response>;
  /** Poll GET / until the session backend is ready (status != 202). */
  waitReady(cookie: string, timeoutMs?: number): Promise<Response>;
  destroy(): Promise<void>;
}

export async function freePort(): Promise<number> {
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

/** Local Siteverify: secret + response + remoteip in, success/error-codes/hostname out. */
export function startSiteverify(secret: string, hostname: string): Promise<{ port: number; close(): Promise<void> }> {
  const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const params = new URLSearchParams(body);
      const out =
        params.get('secret') !== secret
          ? { success: false, 'error-codes': ['invalid-secret'] }
          : (params.get('response') ?? '').startsWith('good')
            ? { success: true, hostname, challenge_ts: new Date().toISOString() }
            : params.get('response') === 'expired-token'
              ? { success: false, 'error-codes': ['timeout-or-duplicate'] }
              : { success: false, 'error-codes': ['invalid-input-response'] };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    });
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      resolve({ port, close: () => new Promise<void>((r) => srv.close(() => r())) });
    });
  });
}

export async function makeHarness(opts: HarnessOptions = {}): Promise<Harness> {
  const clock = (opts.clock as Clock & { set(ms: number): void } | undefined) ?? fixedClock(START_TIME);
  const limits: DemoLimits = { ...DEFAULT_LIMITS, ...opts.limits };
  const turnstileSecret = opts.turnstileSecret ?? TEST_SECRET;
  const sessionKey = opts.sessionKey ?? TEST_SESSION_KEY;
  const demoHost = opts.demoHost ?? TEST_HOST;
  const dbFile = opts.dbFile ?? join(mkdtempSync(join(tmpdir(), 'lw-demo-test-')), 'admission.db');
  const ledger = new AdmissionLedger(await openSqlite(dbFile), clock, limits);
  ledger.init();
  const admission = new LedgerAdmission(ledger);
  const siteverify = await startSiteverify(turnstileSecret, demoHost);
  const backend = new ProcessBackend({
    repoRoot,
    demoWorkspaceDir: join(repoRoot, 'tools/fixtures/demo-workspace'),
    freePort,
  });
  const config: DemoConfig = {
    limits,
    demoPaused: false,
    turnstileSecret,
    sessionKey,
    turnstileSiteKey: 'test-site-key',
    demoHost,
    mcpBaseUrl: opts.mcpBaseUrl ?? `https://${demoHost}`,
    sourceRef: opts.sourceRef ?? '0123456789abcdef0123456789abcdef01234567',
  };
  const router = createRouter({
    config,
    clock,
    admission,
    verifier: new SiteverifyClient(turnstileSecret, `http://127.0.0.1:${siteverify.port}/turnstile/v0/siteverify`),
    burst: new InMemoryBurstLimiter(limits.START_BURST_PER_MINUTE),
    sessions: backend,
  });

  const origin = `https://${demoHost}`;
  let tokenCounter = 0;
  const start = async (ip = '203.0.113.10', token?: string) => {
    token = token ?? `good-${Date.now()}-${++tokenCounter}`;
    const res = await router(
      new Request(`${origin}/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify({ 'cf-turnstile-response': token }),
      }),
    );
    const setCookie = res.headers.get('set-cookie') ?? '';
    const pair = setCookie.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    const cookie = pair; // name=value
    const value = eq >= 0 ? pair.slice(eq + 1) : '';
    return { res, cookie, setCookie, sessionId: value.split('.')[0] ?? '' };
  };
  const get = (path: string, cookie: string) =>
    router(new Request(`${origin}${path}`, { headers: { cookie } }));
  const waitReady = async (cookie: string, timeoutMs = 30_000): Promise<Response> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const res = await get('/', cookie);
      if (res.status !== 202) return res;
      if (Date.now() > deadline) throw new Error('session backend not ready in time');
      await new Promise((r) => setTimeout(r, 250));
    }
  };

  return {
    router,
    clock,
    ledger,
    admission,
    backend,
    config,
    dbFile,
    siteverifyPort: siteverify.port,
    start,
    get,
    waitReady,
    destroy: async () => {
      await backend.destroyAll();
      await siteverify.close();
    },
  };
}

/**
 * Run the router behind a local HTTP endpoint and drive MCP with the official
 * client (resolved from the workspace app's existing devDependency, no new one).
 */
export async function startRouterHttp(h: Harness): Promise<{ port: number; close(): Promise<void> }> {
  const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const request = new Request(`http://127.0.0.1${req.url}`, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        ...(hasBody ? { body: req, duplex: 'half' } : {}),
      } as RequestInit);
      const response = await h.router(request);
      const headers: Record<string, string> = {};
      response.headers.forEach((v, k) => (headers[k] = v));
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    })().catch(() => {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ code: 'INTERNAL', message: 'Internal server error' }));
    });
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = addr && typeof addr === 'object' ? addr.port : 0;
  return { port, close: () => new Promise<void>((r) => srv.close(() => r())) };
}

export interface McpSession {
  callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export async function mcpConnect(h: Harness, mcpToken: string): Promise<McpSession> {
  const { port, close } = await startRouterHttp(h);
  const { createRequire } = await import('node:module');
  const { pathToFileURL } = await import('node:url');
  const req = createRequire(join(repoRoot, 'apps/workspace/package.json'));
  const clientPath = pathToFileURL(req.resolve('@modelcontextprotocol/client')).href;
  // Resolved at runtime from the workspace app's devDependency; typed structurally
  // so the deploy package does not need the SDK as its own dependency.
  interface McpSdk {
    Client: new (info: unknown, opts?: unknown) => { connect(t: unknown): Promise<void>; callTool(r: unknown): Promise<unknown>; close(): Promise<void> };
    StreamableHTTPClientTransport: new (url: URL) => unknown;
  }
  const sdk = (await import(clientPath)) as unknown as McpSdk;
  const client = new sdk.Client(
    { name: 'lw-demo-test', version: '0.0.1' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  await client.connect(new sdk.StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp/${mcpToken}`)));
  return {
    callTool: async (name, args) => {
      const res = await client.callTool({ name, arguments: args });
      return res as unknown as Record<string, unknown>;
    },
    close: async () => {
      await client.close();
      await close();
    },
  };
}
