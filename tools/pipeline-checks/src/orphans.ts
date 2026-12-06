/**
 * Find processes that outlive a command. `logged` gives every run a unique id in the environment variable
 * PIPELINE_RUN_ID. A process that still carries the id after the command has exited was started by the
 * command and not stopped by it (for example a test server whose launcher was killed instead of the server).
 *
 * Linux only: the environment of a process is read from /proc/<pid>/environ. Where /proc does not exist the
 * check finds nothing.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RUN_ID_VAR = 'PIPELINE_RUN_ID';

export interface Survivor {
  pid: number;
  cmd: string;
}

function readNul(path: string): string[] | null {
  try {
    return readFileSync(path, 'utf8').split('\0').filter((s) => s.length > 0);
  } catch {
    return null; // the process ended meanwhile, or belongs to another user
  }
}

export function findMarked(runId: string, procRoot = '/proc', selfPid = process.pid): Survivor[] {
  if (!existsSync(procRoot)) return [];
  const mark = `${RUN_ID_VAR}=${runId}`;
  const found: Survivor[] = [];
  for (const entry of readdirSync(procRoot)) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    if (pid === selfPid) continue;
    const env = readNul(join(procRoot, entry, 'environ'));
    if (!env?.includes(mark)) continue;
    const cmd = (readNul(join(procRoot, entry, 'cmdline')) ?? []).join(' ').slice(0, 120);
    found.push({ pid, cmd });
  }
  return found;
}

export function killAll(survivors: Survivor[]): void {
  for (const s of survivors) {
    try {
      process.kill(s.pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
}

/** Wait until the marked processes are gone, for at most `graceMs`; returns those that are still there. */
export function waitForExit(runId: string, graceMs: number, procRoot = '/proc', selfPid = process.pid): Survivor[] {
  const until = Date.now() + graceMs;
  let left = findMarked(runId, procRoot, selfPid);
  while (left.length > 0 && Date.now() < until) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    left = findMarked(runId, procRoot, selfPid);
  }
  return left;
}
