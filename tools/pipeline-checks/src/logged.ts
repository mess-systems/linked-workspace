/**
 * Run a long command with its complete output saved to a file, and print only a short tail plus the path.
 * Use it instead of piping a command into tail or head: the exit code is the command's own, and nothing is lost.
 *
 *   pipeline-checks logged e2e -- bun run test:e2e
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface LoggedResult {
  status: number;
  lines: number;
  logPath: string;
  tail: string;
}

export function runLogged(root: string, name: string, cmd: string[], tailLines = 40): LoggedResult {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error(`log name "${name}" may use letters, digits, dot, underscore and hyphen only`);
  if (cmd.length === 0) throw new Error('no command given');
  const dir = join(root, '.pipeline-logs');
  mkdirSync(dir, { recursive: true });
  const logPath = join(dir, `${name}.log`);
  // sh merges stderr into stdout in order, so the log reads as the terminal would have shown it.
  const res = spawnSync('sh', ['-c', 'exec "$@" 2>&1', 'sh', ...cmd], { cwd: root, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  const out = res.stdout ?? '';
  writeFileSync(logPath, out);
  const all = out.split('\n');
  if (all[all.length - 1] === '') all.pop();
  return { status: res.status ?? 1, lines: all.length, logPath, tail: all.slice(-tailLines).join('\n') };
}
