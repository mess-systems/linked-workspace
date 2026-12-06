// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shared short-lived workspace server for HTTP acceptance tests.
 * Spawns the real main.ts process and tears down the whole process group so
 * the Bun launcher cannot leave an orphaned server behind.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKSPACE_REPO_ROOT = join(
  fileURLToPath(new URL('.', import.meta.url)),
  '../../../../..',
);

const STOP_GRACE_MS = 3_000;

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      if (!addr || typeof addr === 'string') {
        s.close();
        reject(new Error('no port'));
        return;
      }
      const port = addr.port;
      s.close(() => resolve(port));
    });
  });
}

async function waitReady(port: number): Promise<void> {
  const deadline = Date.now() + 20_000;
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

/**
 * Run `fn` against a live workspace on a throwaway DATA_DIR.
 * Teardown always runs (try/finally) and kills the process group.
 *
 * Spawns `bun` (not process.execPath): Vitest may run under Node, and the
 * workspace entry needs the Bun runtime. detached:true makes the child a
 * process-group leader so teardown can kill the whole tree with
 * process.kill(-pid).
 */
export async function withWorkspaceServer(
  dataDir: string,
  fn: (base: string) => Promise<void>,
): Promise<void> {
  const port = await freePort();
  await mkdir(join(dataDir, 'archjson'), { recursive: true });
  await mkdir(join(dataDir, 'pages'), { recursive: true });

  const child: ChildProcess = spawn('bun', ['apps/workspace/src/main.ts'], {
    cwd: WORKSPACE_REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      AUTH_MODE: 'no-auth',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });

  const stderrChunks: Buffer[] = [];
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });
  child.stdout?.on('data', () => {
    // drain so a full pipe cannot block the server
  });

  try {
    try {
      await waitReady(port);
    } catch (err) {
      const detail = Buffer.concat(stderrChunks).toString('utf8').trim();
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        detail ? `${message}\nserver stderr:\n${detail}` : message,
      );
    }
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await stopServer(child);
  }
}
