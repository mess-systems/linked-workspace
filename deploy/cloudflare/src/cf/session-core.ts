// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Session Durable Object core: starts one container per session with no outbound
 * internet and no secret inside (AC-12), waits for the health endpoint, proxies
 * HTTP and WebSocket to port 8080, ends the container from its alarm at the hard
 * deadline (AC-7) and uses the container's setInactivityTimeout as the idle
 * backstop (AC-6). Plain class with structural context types so tests can drive
 * it with a recording ctx.container; exports.ts wraps it in a DurableObject.
 */
import type { DemoLimits } from '../core/limits.js';
import type { SessionEnv } from '../core/backend.js';
import type { SqlDb } from '../core/sql.js';
import type { Env } from './env.js';

export interface ContainerLike {
  readonly running: boolean;
  readonly images: Record<string, string>;
  start(options: { image: string; instance?: string; enableInternet: boolean; env: Record<string, string> }): void;
  destroy(error?: unknown): Promise<void>;
  getTcpPort(port: number): { fetch(req: Request): Promise<Response> };
  setInactivityTimeout(durationMs: number): Promise<void>;
  interceptOutboundHttp?(addr: string, binding: unknown): Promise<void>;
  interceptOutboundHttps?(addr: string, binding: unknown): Promise<void>;
  interceptAllOutboundHttp?(binding: unknown): Promise<void>;
}

export interface DoStorageLike {
  sql: SqlDb;
  put(key: string, value: unknown): Promise<void>;
  get<T = unknown>(key: string): Promise<T | undefined>;
  setAlarm(timestamp: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface DoCtxLike {
  id: { name?: string };
  container: ContainerLike;
  storage: DoStorageLike;
}

/** Environment of the session container: no secret, no model key, no agent address (AC-12). */
export function containerEnv(se: SessionEnv, demoHost: string): Record<string, string> {
  return {
    PORT: '8080',
    DATA_DIR: '/data/demo-workspace',
    PERSISTENCE_DIR: '/data/yjs',
    LINKED_WORKSPACE_REPO_ROOT: '/app',
    AUTH_MODE: 'no-auth',
    POLICY_MODE: 'allow-all',
    DEMO_MODE: '1',
    SOURCE_REF: se.sourceRef,
    DEMO_MCP_URL: se.mcpUrl,
    COLLAB_AGENT_CORS_ORIGIN: `https://${demoHost}`,
  };
}

export function containerInstance(env: Env): string {
  return env.CONTAINER_INSTANCE === 'standard-1' ? 'standard-1' : 'basic';
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export class SessionCore {
  constructor(
    private ctx: DoCtxLike,
    private env: Env,
    private limits: DemoLimits,
  ) {}

  private async sessionEnv(): Promise<SessionEnv> {
    const stored = await this.ctx.storage.get<SessionEnv>('sessionEnv');
    return (
      stored ?? {
        mcpUrl: '',
        sourceRef: this.env.SOURCE_REF ?? 'dev',
        demoHost: this.env.DEMO_HOST ?? 'demo.mess.systems',
        deadline: 0,
      }
    );
  }

  /** Start the container on first use: internet off, no outbound intercepts (AC-12). */
  async ensureContainer(): Promise<void> {
    if (this.ctx.container.running) return;
    const se = await this.sessionEnv();
    this.ctx.container.start({
      image: this.ctx.container.images['base']!,
      instance: containerInstance(this.env),
      enableInternet: false,
      env: containerEnv(se, se.demoHost),
    });
    // Platform backstop for the idle end (AC-6); the Session alarm is the real enforcement.
    await this.ctx.container.setInactivityTimeout(this.limits.IDLE_MINUTES * 60 * 1000);
    if (se.deadline > 0) await this.ctx.storage.setAlarm(se.deadline);
  }

  async isReady(): Promise<boolean> {
    if (!this.ctx.container.running) return false;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await this.ctx.container.getTcpPort(8080).fetch(new Request('http://127.0.0.1:8080/ready', { signal: ctrl.signal }));
        return res.ok;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return false;
    }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/init') {
      const opts = (await req.json()) as SessionEnv;
      await this.ctx.storage.put('sessionEnv', opts);
      if (opts.deadline > 0) await this.ctx.storage.setAlarm(opts.deadline);
      return json({ ok: true });
    }
    if (url.pathname === '/ready') {
      return json({ ready: await this.isReady() });
    }
    await this.ensureContainer();
    const port = this.ctx.container.getTcpPort(8080);
    // HTTP and WebSocket both go to port 8080; an Upgrade header makes the
    // Fetcher return the 101 response with its webSocket, which proxies as-is.
    const target = new Request(`http://127.0.0.1:8080${url.pathname}${url.search}`, req);
    return port.fetch(target);
  }

  /** Hard deadline of the session (AC-7): destroy the container and end the lease. */
  async alarm(): Promise<void> {
    try {
      await this.ctx.container.destroy();
    } catch {
      // already gone
    }
    const name = this.ctx.id.name;
    if (name) {
      try {
        const stub = this.env.ADMISSION.get(this.env.ADMISSION.idFromName('admission'));
        await stub.fetch(
          new Request('https://admission.example.com/rpc', {
            method: 'POST',
            body: JSON.stringify({ op: 'end', sessionId: name, now: Date.now(), reason: 'alarm' }),
          }),
        );
      } catch {
        // the ledger also releases expired leases on the next start (AC-10)
      }
    }
  }
}
