// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-019 AC-12: the session container is started with internet access off and
// no outbound intercept, and its environment holds no secret, no model key and no
// agent address. Checked against a recording ctx.container.
import { describe, expect, it } from 'vitest';
import { SessionCore, containerEnv, type ContainerLike, type DoCtxLike, type DoStorageLike } from './session-core.js';
import { openSqlite } from '../core/sql.js';
import { DEFAULT_LIMITS } from '../core/limits.js';
import type { Env } from './env.js';

const realNow = Date.now.bind(Date);

function recordingCtx() {
  const calls: {
    start?: { image: string; instance?: string; enableInternet: boolean; env: Record<string, string> };
    destroys: number;
    inactivityMs?: number;
    intercepts: string[];
    alarms: number[];
    proxied: string[];
  } = { destroys: 0, intercepts: [], alarms: [], proxied: [] };
  const container: ContainerLike = {
    running: false,
    images: { base: 'registry-ref/base@sha256:abc' },
    start(options) {
      calls.start = options;
      (container as { running: boolean }).running = true;
    },
    async destroy() {
      calls.destroys += 1;
      (container as { running: boolean }).running = false;
    },
    getTcpPort: () => ({
      fetch: async (req: Request) => {
        calls.proxied.push(new URL(req.url).pathname);
        if (new URL(req.url).pathname === '/ready') return new Response('{"status":"ready"}', { status: 200 });
        return new Response('proxied', { status: 200 });
      },
    }),
    async setInactivityTimeout(ms: number) {
      calls.inactivityMs = Number(ms);
    },
    interceptOutboundHttp: async (addr: string) => {
      calls.intercepts.push(`http:${addr}`);
    },
    interceptOutboundHttps: async (addr: string) => {
      calls.intercepts.push(`https:${addr}`);
    },
    interceptAllOutboundHttp: async () => {
      calls.intercepts.push('all-http');
    },
  };
  const kv = new Map<string, unknown>();
  const storage: DoStorageLike = {
    sql: undefined as never, // set below
    put: async (k, v) => void kv.set(k, v),
    get: async <T>(k: string) => kv.get(k) as T | undefined,
    setAlarm: async (t: number) => {
      calls.alarms.push(t);
    },
    deleteAlarm: async () => undefined,
  };
  return { calls, container, storage };
}

describe('lw-chg-019 SessionDO core', () => {
  it('[lw-chg-019-public-demo-cloudflare/AC-12] container starts with enableInternet: false, no intercepts, and a secret-free environment', async () => {
    const { calls, container, storage } = recordingCtx();
    storage.sql = await openSqlite(':memory:');
    const ctx: DoCtxLike = { id: { name: 'sess-ac12' }, container, storage };
    const admissionCalls: unknown[] = [];
    const env = {
      CONTAINER_INSTANCE: 'basic',
      SOURCE_REF: '0123456789abcdef0123456789abcdef01234567',
      DEMO_HOST: 'demo.example.com',
      TURNSTILE_SECRET: 'super-secret-turnstile',
      SESSION_KEY: 'super-secret-session-key',
      ADMISSION: {
        idFromName: () => 'adm',
        get: () => ({
          fetch: async (req: Request) => {
            admissionCalls.push(await req.json());
            return new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } });
          },
        }),
      },
    } as unknown as Env;
    const core = new SessionCore(ctx, env, { ...DEFAULT_LIMITS, IDLE_MINUTES: 3 });

    const deadline = Date.now() + 20 * 60 * 1000;
    await core.fetch(
      new Request('https://session.example.com/init', {
        method: 'POST',
        body: JSON.stringify({
          mcpUrl: 'https://demo.example.com/mcp/sess-ac12.mac',
          sourceRef: env.SOURCE_REF,
          demoHost: 'demo.example.com',
          deadline,
        }),
      }),
    );
    // first real request starts the container
    const res = await core.fetch(new Request('https://session.example.com/api/workspace'));
    expect(res.status).toBe(200);

    expect(calls.start).toBeDefined();
    expect(calls.start!.image).toBe('registry-ref/base@sha256:abc');
    expect(calls.start!.instance).toBe('basic');
    expect(calls.start!.enableInternet).toBe(false);
    // no outbound intercept of any kind
    expect(calls.intercepts).toEqual([]);
    // environment: the demo variables, and nothing secret
    const cenv = calls.start!.env;
    expect(cenv['DEMO_MODE']).toBe('1');
    expect(cenv['DATA_DIR']).toBe('/data/demo-workspace');
    expect(cenv['PORT']).toBe('8080');
    expect(cenv['AUTH_MODE']).toBe('no-auth');
    expect(cenv['POLICY_MODE']).toBe('allow-all');
    expect(cenv['SOURCE_REF']).toBe(env.SOURCE_REF);
    expect(cenv['DEMO_MCP_URL']).toBe('https://demo.example.com/mcp/sess-ac12.mac');
    expect(Object.keys(cenv).some((k) => k.startsWith('AGENT_'))).toBe(false);
    for (const v of Object.values(cenv)) {
      expect(v).not.toContain('super-secret');
    }
    // idle backstop, and the alarm sits at the earlier of deadline and idle end
    expect(calls.inactivityMs).toBe(3 * 60 * 1000);
    const lastActivity = (await storage.get<number>('lastActivity'))!;
    expect(calls.alarms).toContain(Math.min(deadline, lastActivity + 3 * 60 * 1000));
    // the request was proxied to port 8080
    expect(calls.proxied).toContain('/api/workspace');

    // alarm before either deadline reschedules instead of destroying
    await core.alarm();
    expect(calls.destroys).toBe(0);

    // alarm at the hard deadline destroys the container and ends the lease
    await storage.put('lastActivity', Date.now()); // keep idle from firing first
    Object.defineProperty(Date, 'now', { value: () => deadline + 1, configurable: true });
    try {
      await core.alarm();
    } finally {
      Object.defineProperty(Date, 'now', { value: () => realNow(), configurable: true });
    }
    expect(calls.destroys).toBe(1);
    expect(admissionCalls).toContainEqual({ op: 'end', sessionId: 'sess-ac12', now: expect.any(Number), reason: 'max-length' });

    // alarm at the idle end (activity long past) ends with reason idle
    const { calls: calls2, container: container2, storage: storage2 } = recordingCtx();
    storage2.sql = await openSqlite(':memory:');
    const ctx2: DoCtxLike = { id: { name: 'sess-ac12b' }, container: container2, storage: storage2 };
    const admissionCalls2: unknown[] = [];
    const env2 = { ...env, ADMISSION: { idFromName: () => 'adm', get: () => ({ fetch: async (req: Request) => { admissionCalls2.push(await req.json()); return new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }); } }) } };
    const core2 = new SessionCore(ctx2, env2 as unknown as Env, { ...DEFAULT_LIMITS, IDLE_MINUTES: 3 });
    const farDeadline = Date.now() + 60 * 60 * 1000;
    await core2.fetch(new Request('https://session.example.com/init', { method: 'POST', body: JSON.stringify({ mcpUrl: '', sourceRef: 'x', demoHost: 'demo.example.com', deadline: farDeadline }) }));
    await storage2.put('lastActivity', Date.now() - 4 * 60 * 1000); // idle 3m already passed
    await core2.alarm();
    expect(calls2.destroys).toBe(1);
    expect(admissionCalls2).toContainEqual({ op: 'end', sessionId: 'sess-ac12b', now: expect.any(Number), reason: 'idle' });
  });

  it('[lw-chg-019-public-demo-cloudflare/AC-12] containerEnv carries no agent or secret keys', () => {
    const env = containerEnv(
      { mcpUrl: 'https://demo.example.com/mcp/x.y', sourceRef: 'abc1234', demoHost: 'demo.example.com', deadline: 0 },
      'demo.example.com',
    );
    expect(Object.keys(env).sort()).toEqual(
      ['AUTH_MODE', 'COLLAB_AGENT_CORS_ORIGIN', 'DATA_DIR', 'DEMO_MCP_URL', 'DEMO_MODE', 'LINKED_WORKSPACE_REPO_ROOT', 'PERSISTENCE_DIR', 'POLICY_MODE', 'PORT', 'SOURCE_REF'].sort(),
    );
  });
});
