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
        demoHost: this.env.DEMO_HOST ?? 'demo.gov.ext.svc.mess.systems',
        deadline: 0,
      }
    );
  }

  private async lastActivity(): Promise<number> {
    return (await this.ctx.storage.get<number>('lastActivity')) ?? 0;
  }

  /**
   * One alarm per DO: schedule it at the earlier of the hard deadline (AC-7) and
   * the idle end (AC-6), refreshed on every request.
   */
  private async scheduleAlarm(now: number): Promise<void> {
    const se = await this.sessionEnv();
    const last = await this.lastActivity();
    const idleDeadline = last > 0 ? last + this.limits.IDLE_MINUTES * 60 * 1000 : now + this.limits.IDLE_MINUTES * 60 * 1000;
    const next = se.deadline > 0 ? Math.min(se.deadline, idleDeadline) : idleDeadline;
    if (next > now) await this.ctx.storage.setAlarm(next);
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
    await this.scheduleAlarm(Date.now());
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
      // Merge with the stored env: a re-created handle (deadline 0) must not
      // clobber the original deadline or drop the alarm.
      const stored = (await this.ctx.storage.get<SessionEnv>('sessionEnv')) ?? null;
      const merged: SessionEnv = { ...opts, deadline: opts.deadline > 0 ? opts.deadline : (stored?.deadline ?? 0) };
      await this.ctx.storage.put('sessionEnv', merged);
      await this.ctx.storage.put('lastActivity', Date.now());
      // Start the container at init, not on the first proxied request: the
      // router polls /ready before forwarding, which would otherwise never
      // reach the fetch path that starts the container (cold-start deadlock).
      await this.ensureContainer();
      return json({ ok: true });
    }
    if (url.pathname === '/ready') {
      return json({ ready: await this.isReady() });
    }
    await this.ensureContainer();
    // Every proxied request is activity: refresh the idle alarm (AC-6).
    await this.ctx.storage.put('lastActivity', Date.now());
    await this.scheduleAlarm(Date.now());
    const port = this.ctx.container.getTcpPort(8080);
    // The router strips the visitor's cookies, but the session server separates
    // the browser UI from scripted callers by its own lw_ui cookie (lw-chg-012).
    // Fetch it once from the container and inject it into proxied requests, so
    // browser edits are accepted as human writes inside the session only.
    let uiToken = await this.ctx.storage.get<string>('uiToken');
    if (!uiToken) {
      const hello = await port.fetch(new Request('http://127.0.0.1:8080/'));
      const m = /lw_ui=([^;]+)/.exec(hello.headers.get('set-cookie') ?? '');
      if (m) {
        uiToken = m[1]!;
        await this.ctx.storage.put('uiToken', uiToken);
      }
    }
    const headers = new Headers(req.headers);
    if (uiToken) headers.set('cookie', `lw_ui=${uiToken}`);
    // HTTP and WebSocket both go to port 8080; an Upgrade header makes the
    // Fetcher return the 101 response with its webSocket, which proxies as-is.
    const target = new Request(`http://127.0.0.1:8080${url.pathname}${url.search}`, {
      method: req.method,
      headers,
      body: req.body,
      duplex: 'half',
    } as RequestInit);
    return port.fetch(target);
  }

  /**
   * The single alarm fires at the earlier of the hard deadline (AC-7) and the
   * idle end (AC-6): destroy the container, end the lease with the matching
   * reason, and reschedule if the alarm fired early (spurious wakeup).
   */
  async alarm(): Promise<void> {
    const now = Date.now();
    const se = await this.sessionEnv();
    const last = await this.lastActivity();
    const idleDeadline = last > 0 ? last + this.limits.IDLE_MINUTES * 60 * 1000 : 0;
    const idleDue = idleDeadline > 0 && now >= idleDeadline;
    const deadlineDue = se.deadline > 0 && now >= se.deadline;
    if (!idleDue && !deadlineDue) {
      await this.scheduleAlarm(now);
      return;
    }
    const reason = deadlineDue ? 'max-length' : 'idle';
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
            body: JSON.stringify({ op: 'end', sessionId: name, now, reason }),
          }),
        );
      } catch {
        // the ledger also releases expired leases on the next start (AC-10)
      }
    }
  }
}
