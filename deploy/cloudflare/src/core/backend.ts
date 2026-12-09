// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Session backend interface. The Cloudflare adapter starts one container per
 * session; tests use ProcessBackend, which runs the real workspace server as a
 * local Bun process per session with a fresh copy of the demo sample workspace.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface SessionEnv {
  /** MCP address of this session, shown in the editor's "Connect your agent" panel. */
  mcpUrl: string;
  sourceRef: string;
  demoHost: string;
  /** Hard end of the session in ms (SESSION_MAX_MINUTES); 0 when unknown (re-created handle). */
  deadline: number;
}

export interface SessionHandle {
  /** True when the backend answers its health endpoint (the container is up). */
  ready(): Promise<boolean>;
  fetch(req: Request): Promise<Response>;
}

export interface SessionFactory {
  create(sessionId: string, env: SessionEnv): Promise<SessionHandle>;
}

export interface ProcessBackendOptions {
  repoRoot: string;
  /** Fixture copied into every session's DATA_DIR (the demo sample workspace). */
  demoWorkspaceDir: string;
  freePort(): Promise<number>;
  fetchFn?: typeof fetch;
  readyTimeoutMs?: number;
}

/**
 * One real workspace server process per session on a free port. Used by the
 * integration tests and by the local dev server (`bun deploy/cloudflare/src/dev-server.ts`).
 */
export class ProcessBackend implements SessionFactory {
  private procs = new Map<string, { proc: ChildProcess; port: number; dataDir: string; persistenceDir: string }>();

  constructor(private opts: ProcessBackendOptions) {}

  async create(sessionId: string, env: SessionEnv): Promise<SessionHandle> {
    const port = await this.opts.freePort();
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-demo-session-'));
    await cp(this.opts.demoWorkspaceDir, dataDir, { recursive: true });
    // Per-session persistence: a shared LevelDB dir would lock across processes.
    const persistenceDir = await mkdtemp(join(tmpdir(), 'lw-demo-yjs-'));
    const proc = spawn('bun', [join(this.opts.repoRoot, 'apps/workspace/src/main.ts')], {
      env: {
        ...process.env,
        LD_LIBRARY_PATH: '/usr/lib:/lib',
        PORT: String(port),
        DATA_DIR: dataDir,
        PERSISTENCE_DIR: persistenceDir,
        LINKED_WORKSPACE_REPO_ROOT: this.opts.repoRoot,
        AUTH_MODE: 'no-auth',
        POLICY_MODE: 'allow-all',
        DEMO_MODE: '1',
        SOURCE_REF: env.sourceRef,
        DEMO_MCP_URL: env.mcpUrl,
        COLLAB_AGENT_CORS_ORIGIN: `https://${env.demoHost}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Drain the pipes: an unread pipe buffer would block the session server.
    const tag = `[lw-demo-session ${sessionId.slice(0, 8)}]`;
    proc.stdout?.on('data', (chunk: Buffer) => process.stdout.write(chunk.toString().split('\n').filter(Boolean).map((l) => `${tag} ${l}\n`).join('')));
    proc.stderr?.on('data', (chunk: Buffer) => process.stderr.write(chunk.toString().split('\n').filter(Boolean).map((l) => `${tag} ${l}\n`).join('')));
    this.procs.set(sessionId, { proc, port, dataDir, persistenceDir });
    const base = `http://127.0.0.1:${port}`;
    const fetchFn = this.opts.fetchFn ?? fetch;
    const isReady = async (): Promise<boolean> => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1500);
        try {
          const res = await fetchFn(`${base}/ready`, { signal: ctrl.signal });
          return res.ok;
        } finally {
          clearTimeout(timer);
        }
      } catch {
        return false;
      }
    };
    // Non-blocking: the router shows the "starting" page until ready() is true.
    void (async () => {
      const deadline = Date.now() + (this.opts.readyTimeoutMs ?? 60_000);
      while (Date.now() < deadline) {
        if (await isReady()) return;
        await new Promise((r) => setTimeout(r, 200));
      }
    })();
    // The router strips the visitor's cookies, but the session server separates
    // the browser UI from scripted callers by its own lw_ui cookie (lw-chg-012).
    // Fetch it once from the backend and inject it into every proxied request, so
    // browser edits are accepted as human writes inside the session only.
    let uiCookie: string | null = null;
    const ensureUiCookie = async (): Promise<void> => {
      if (uiCookie) return;
      const res = await fetchFn(base + '/');
      const setCookie = res.headers.get('set-cookie') ?? '';
      const m = /lw_ui=([^;]+)/.exec(setCookie);
      if (m) uiCookie = `lw_ui=${m[1]}`;
    };
    return {
      ready: isReady,
      fetch: async (req: Request) => {
        const url = new URL(req.url);
        await ensureUiCookie();
        const headers = new Headers(req.headers);
        if (uiCookie) headers.set('cookie', uiCookie);
        return fetchFn(new Request(`${base}${url.pathname}${url.search}`, { method: req.method, headers, body: req.body, duplex: 'half' } as RequestInit));
      },
    };
  }

  /** Port of the session's server process (used by the dev server's WebSocket proxy). */
  portOf(sessionId: string): number | undefined {
    return this.procs.get(sessionId)?.port;
  }

  async destroy(sessionId: string): Promise<void> {
    const entry = this.procs.get(sessionId);
    if (!entry) return;
    this.procs.delete(sessionId);
    entry.proc.kill('SIGTERM');
    await rm(entry.dataDir, { recursive: true, force: true }).catch(() => undefined);
    await rm(entry.persistenceDir, { recursive: true, force: true }).catch(() => undefined);
  }

  async destroyAll(): Promise<void> {
    for (const id of [...this.procs.keys()]) await this.destroy(id);
  }
}
