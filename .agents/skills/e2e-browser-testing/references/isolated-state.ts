/**
 * A fresh, empty state directory per test run.
 *
 * Servers under test keep state on disk: model files, a session or persistence cache, uploads. When two runs
 * (or a run and a developer's preview) point at the same directory, a test sees what an earlier or crashed run
 * left behind, and the same test passes or fails depending on history. Give every run its own directories,
 * outside the repository, and pass them to the server through the environment.
 *
 * In a Playwright config (the variable names are the ones your server reads):
 *
 *   const state = createRunState({ DATA_DIR: 'data', PERSISTENCE_DIR: 'persistence' });
 *   // webServer: { command: '...', env: { ...process.env, ...state.env } }
 *   // process.on('exit', state.cleanup);
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface RunState {
  /** Parent of all directories of this run. */
  root: string;
  /** Environment variables that point at the directories, ready to merge into the server's env. */
  env: Record<string, string>;
  /** Remove everything. Call it on exit; a failed run may keep the directory for inspection instead. */
  cleanup(): void;
}

/** `dirs` maps an environment variable name to the name of a subdirectory, for example { DATA_DIR: 'data' }. */
export function createRunState(dirs: Record<string, string>, prefix = 'e2e-'): RunState {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const env: Record<string, string> = {};
  for (const [variable, name] of Object.entries(dirs)) {
    const dir = join(root, name);
    mkdirSync(dir, { recursive: true });
    env[variable] = dir;
  }
  return { root, env, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
