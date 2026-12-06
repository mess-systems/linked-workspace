// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shared short-lived workspace server for HTTP acceptance tests.
 * Spawns the real main.ts process and tears down the whole process group so
 * the Bun launcher cannot leave an orphaned server behind.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKSPACE_REPO_ROOT = join(
  fileURLToPath(new URL('.', import.meta.url)),
  '../../../../..',
);

const STOP_GRACE_MS = 3_000;
const PORT_FILE_WAIT_MS = 20_000;
const READY_WAIT_MS = 20_000;

export type WorkspaceServer = {
  base: string;
  port: number;
  /** Resolve when a drained stdout/stderr line matches `predicate`. */
  waitForLog: (predicate: (line: string) => boolean, timeoutMs?: number) => Promise<string>;
};

/** Signal the process group (detached spawn). Falls back to the child pid. */
function signalProcessTree(child: ChildProcess, signal: NodeJS.Signals): void {
  const pid = child.pid;
  if (pid === undefined) return;
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // already gone
    }
  }
}

async function stopServer(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  signalProcessTree(child, 'SIGTERM');
  await new Promise<void>((resolve) => {
    const t = setTimeout(() => {
      signalProcessTree(child, 'SIGKILL');
      resolve();
    }, STOP_GRACE_MS);
    child.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

async function waitForPortFile(portFile: string, child: ChildProcess): Promise<number> {
  const deadline = Date.now() + PORT_FILE_WAIT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error('server exited before writing the port file');
    }
    try {
      const raw = (await readFile(portFile, 'utf8')).trim();
      const port = Number(raw);
      if (Number.isInteger(port) && port > 0) return port;
    } catch {
      // not written yet
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timed out waiting for LW_TEST_PORT_FILE');
}

async function waitReady(port: number): Promise<void> {
  const deadline = Date.now() + READY_WAIT_MS;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/ready`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server not ready');
}

function createLogWaiter(
  child: ChildProcess,
): {
  waitForLog: WorkspaceServer['waitForLog'];
  attach: () => void;
  dump: () => string;
} {
  const lines: string[] = [];
  const waiters: Array<{
    predicate: (line: string) => boolean;
    resolve: (line: string) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  const onLine = (line: string): void => {
    if (!line) return;
    lines.push(line);
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i]!;
      if (w.predicate(line)) {
        clearTimeout(w.timer);
        waiters.splice(i, 1);
        w.resolve(line);
      }
    }
  };

  const onChunk = (chunk: Buffer): void => {
    const text = chunk.toString('utf8');
    for (const part of text.split(/\r?\n/)) {
      if (part.length > 0) onLine(part);
    }
  };

  return {
    attach() {
      child.stdout?.on('data', onChunk);
      child.stderr?.on('data', onChunk);
    },
    dump() {
      return lines.join('\n');
    },
    waitForLog(predicate, timeoutMs = 10_000) {
      for (const line of lines) {
        if (predicate(line)) return Promise.resolve(line);
      }
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the timer callback runs after entry is initialised
          const idx = waiters.indexOf(entry);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error('timed out waiting for server log line'));
        }, timeoutMs);
        const entry = { predicate, resolve, reject, timer };
        waiters.push(entry);
      });
    },
  };
}

/**
 * Run `fn` against a live workspace on a throwaway DATA_DIR.
 * Teardown always runs (try/finally) and kills the process group.
 *
 * Binds PORT=0 inside the server (no free-port race). The bound port is
 * reported through LW_TEST_PORT_FILE. Spawns bun with detached:true so
 * teardown can kill the process group; Vitest may run under Node, so we do
 * not use process.execPath.
 */
export async function withWorkspaceServer(
  dataDir: string,
  fn: (server: WorkspaceServer) => Promise<void>,
): Promise<void> {
  await mkdir(join(dataDir, 'archjson'), { recursive: true });
  await mkdir(join(dataDir, 'pages'), { recursive: true });

  const portDir = await mkdtemp(join(tmpdir(), 'lw-port-'));
  const portFile = join(portDir, 'port');

  const child: ChildProcess = spawn('bun', ['apps/workspace/src/main.ts'], {
    cwd: WORKSPACE_REPO_ROOT,
    env: {
      ...process.env,
      PORT: '0',
      LW_TEST_PORT_FILE: portFile,
      DATA_DIR: dataDir,
      AUTH_MODE: 'no-auth',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });

  const logs = createLogWaiter(child);
  logs.attach();

  try {
    let port: number;
    try {
      port = await waitForPortFile(portFile, child);
      await waitReady(port);
    } catch (err) {
      const detail = logs.dump().trim();
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(detail ? `${message}\nserver log:\n${detail}` : message);
    }
    await fn({
      base: `http://127.0.0.1:${port}`,
      port,
      waitForLog: logs.waitForLog,
    });
  } finally {
    await stopServer(child);
    await rm(portDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Open a WebSocket room and wait until the server has hydrated/joined it
 * (log line), instead of a fixed sleep.
 */
export async function openHydratedRoom(
  server: WorkspaceServer,
  modelId: string,
): Promise<WebSocket> {
  const url = new URL(server.base);
  const ws = new WebSocket(`ws://${url.host}/${encodeURIComponent(modelId)}`);
  const opened = new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('ws open timeout')), 10_000);
    ws.addEventListener('open', () => {
      clearTimeout(t);
      resolve();
    });
    ws.addEventListener('error', (ev) => {
      clearTimeout(t);
      reject(ev);
    });
  });
  const joined = server.waitForLog(
    (line) =>
      line.includes('client connected') && line.includes(`room: ${modelId}`),
    10_000,
  );
  await Promise.all([opened, joined]);
  return ws;
}
