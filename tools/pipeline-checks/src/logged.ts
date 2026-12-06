/**
 * Run a long command with its complete output saved to a file, and print only a short tail plus the path.
 * Use it instead of piping a command into tail or head: the exit code is the command's own, and nothing is lost.
 *
 *   pipeline-checks logged e2e -- bun run test:e2e
 *
 * The run also fails when the command leaves a process behind (see orphans.ts): a test that starts a server and
 * does not stop it would otherwise pass today and pile up servers over the next runs. Leftovers are killed.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { killAll, RUN_ID_VAR, waitForExit, type Survivor } from './orphans.ts';

/** Time a server gets to finish shutting down after the command has exited. */
export const LEAK_GRACE_MS = 1500;

export interface LoggedResult {
  status: number;
  lines: number;
  logPath: string;
  tail: string;
  /** Id carried in PIPELINE_RUN_ID by every process of this run. */
  runId: string;
  /** Processes of the run that were still alive after the command exited (they have been killed). */
  leaked: Survivor[];
}

export function runLogged(root: string, name: string, cmd: string[], tailLines = 40): LoggedResult {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error(`log name "${name}" may use letters, digits, dot, underscore and hyphen only`);
  if (cmd.length === 0) throw new Error('no command given');
  const dir = join(root, '.pipeline-logs');
  mkdirSync(dir, { recursive: true });
  const logPath = join(dir, `${name}.log`);
  // The command writes straight into the log file, stderr merged into stdout, so the log reads as the terminal
  // would have shown it. A pipe would stay open as long as a leaked child lives, and this call would wait for it.
  writeFileSync(logPath, '');
  const runId = randomUUID();
  const res = spawnSync('sh', ['-c', 'log=$1; shift; exec "$@" >"$log" 2>&1', 'sh', logPath, ...cmd], {
    cwd: root,
    env: { ...process.env, [RUN_ID_VAR]: runId },
  });
  const leaked = waitForExit(runId, LEAK_GRACE_MS);
  let status = res.status ?? 1;
  if (leaked.length > 0) {
    killAll(leaked);
    const lines = leaked.map((l) => `LEAKED: pid ${l.pid} ${l.cmd}`);
    const existing = readFileSync(logPath, 'utf8');
    appendFileSync(
      logPath,
      `${existing === '' || existing.endsWith('\n') ? '' : '\n'}${lines.join('\n')}\nLEAKED: ${leaked.length} process(es) outlived the command and were killed. Stop servers in the test teardown (see the e2e-browser-testing skill, section 6).\n`,
    );
    if (status === 0) status = 1;
  }
  const out = readFileSync(logPath, 'utf8');
  const all = out.split('\n');
  if (all[all.length - 1] === '') all.pop();
  return { status, lines: all.length, logPath, tail: all.slice(-tailLines).join('\n'), runId, leaked };
}
