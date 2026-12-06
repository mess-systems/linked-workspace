/**
 * Start a server for a test and stop all of it.
 *
 * Why a process group: a launcher such as `bun run`, `npm start` or a shell script can be a wrapper that starts
 * the real server as its child. Killing the wrapper's pid ends the wrapper and leaves the server running.
 * The child below is spawned detached, which makes it the leader of a new process group (Node.js
 * `child_process`, option `detached`). A negative pid sends the signal to the whole group (kill(2)).
 *
 * Use it from a test or a global setup:
 *
 *   await withServer({ command: 'bun', args: ['src/server.ts'], env: { PORT: '0' } }, async (srv) => {
 *     await srv.waitForOutput(/listening on (\d+)/);
 *   });
 */
import { spawn, type ChildProcess } from 'node:child_process';

export interface ServerOptions {
  command: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  /** Time between SIGTERM and SIGKILL. Default 3000. */
  graceMs?: number;
}

export interface Server {
  child: ChildProcess;
  /** Everything the server wrote to stdout and stderr so far. */
  output(): string;
  /** Resolve with the first match of `pattern` in the output, or reject on timeout. */
  waitForOutput(pattern: RegExp, timeoutMs?: number): Promise<RegExpMatchArray>;
  /** Stop the whole group and wait until it is gone. Safe to call twice. */
  stop(): Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0); // signal 0 only checks that the group exists
    return true;
  } catch {
    return false;
  }
}

function signalGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // the group is already gone
  }
}

async function waitGone(pid: number, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (!groupAlive(pid)) return true;
    await sleep(25);
  }
  return !groupAlive(pid);
}

export function startServer(opts: ServerOptions): Server {
  const child = spawn(opts.command, opts.args ?? [], {
    cwd: opts.cwd,
    env: { ...process.env, ...opts.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  let text = '';
  // Read both pipes for the whole life of the server. A pipe that nobody reads fills up and blocks the server.
  const collect = (chunk: Buffer) => {
    text += chunk.toString('utf8');
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  const pid = child.pid;
  if (pid === undefined) throw new Error(`could not start ${opts.command}`);

  return {
    child,
    output: () => text,
    async waitForOutput(pattern, timeoutMs = 10_000) {
      const until = Date.now() + timeoutMs;
      while (Date.now() < until) {
        const m = text.match(pattern);
        if (m) return m;
        if (!groupAlive(pid)) break;
        await sleep(25);
      }
      throw new Error(`no output matching ${pattern} within ${timeoutMs} ms; output so far:\n${text}`);
    },
    async stop() {
      signalGroup(pid, 'SIGTERM');
      if (await waitGone(pid, opts.graceMs ?? 3000)) return;
      signalGroup(pid, 'SIGKILL');
      if (!(await waitGone(pid, 2000))) throw new Error(`process group ${pid} did not exit after SIGKILL`);
    },
  };
}

/** Run `fn` against a started server. The group is stopped even when `fn` throws. */
export async function withServer<T>(opts: ServerOptions, fn: (server: Server) => Promise<T>): Promise<T> {
  const server = startServer(opts);
  try {
    return await fn(server);
  } finally {
    await server.stop();
  }
}
