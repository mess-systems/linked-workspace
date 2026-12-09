#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Review stand: build the app and run it in the foreground with a throwaway copy of the fixture
 * workspace (tools/fixtures/workspace). No secrets are needed. Ctrl+C stops it and removes the copy.
 *
 * Usage:
 *   bun run preview                    # http://127.0.0.1:8180/
 *   PORT=8200 bun run preview
 *   bun run preview -- --mock-agent    # also start the mock model so the agent dock answers
 *   bun run preview -- --no-build      # skip the build when dist/ is current
 *   bun run preview -- --keep-data     # preserve the throwaway data copy on stop
 *
 * The server binds all interfaces (app default). Run it on a network you trust.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { busyPortMessage, isPortFree, parsePreviewArgs } from './preview-lib.js';

// process.execPath is the bun binary itself: a shell shim called "bun" would not forward signals to its child.
const root = join(import.meta.dir, '..');

let opts;
try {
  opts = parsePreviewArgs(process.argv.slice(2), process.env);
} catch (err) {
  console.error(`preview: ${(err as Error).message}`);
  process.exit(2);
}

for (const port of opts.mockAgent ? [opts.port, opts.mockPort] : [opts.port]) {
  if (!(await isPortFree(port))) {
    console.error(busyPortMessage(port));
    process.exit(1);
  }
}

if (opts.build) {
  console.log('preview: building (bun run build) ...');
  const res = spawnSync(process.execPath, ['run', 'build'], { cwd: root, stdio: 'inherit' });
  if (res.status !== 0) {
    console.error('preview: build failed');
    process.exit(res.status ?? 1);
  }
}

const dataDir = mkdtempSync(join(tmpdir(), 'lw-preview-'));
cpSync(join(root, 'tools', 'fixtures', 'workspace'), join(dataDir, 'workspace'), { recursive: true });

// lw-chg-021 AC-6: remember the commit the stand started from, to warn about drift.
const startCommit =
  spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout?.trim() ?? 'unknown';

const children: ChildProcess[] = [];
let stopping = false;

function stop(code: number): void {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill('SIGTERM');
  // lw-chg-021 AC-6/AC-11: warn about HEAD drift and about the data lifecycle.
  const headNow =
    spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout?.trim() ?? 'unknown';
  if (headNow !== startCommit) {
    console.warn(`preview: working tree HEAD moved (${startCommit} -> ${headNow}); restart the stand after merges.`);
  }
  if (opts.keepData) {
    console.log(`preview: data kept at ${join(dataDir, 'workspace')}`);
  } else {
    rmSync(dataDir, { recursive: true, force: true });
    console.log(`preview: throwaway data removed (was ${join(dataDir, 'workspace')}); use --keep-data to preserve it.`);
  }
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

const env: NodeJS.ProcessEnv = {
  ...process.env,
  PORT: String(opts.port),
  DATA_DIR: join(dataDir, 'workspace'),
  PERSISTENCE_DIR: join(dataDir, 'yjs'),
};

if (opts.mockAgent) {
  const mock = spawn(process.execPath, ['apps/workspace/tests/e2e/mock-llm.ts'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, LW_E2E_LLM_PORT: String(opts.mockPort) },
  });
  children.push(mock);
  env.AGENT_BASE_URL = `http://127.0.0.1:${opts.mockPort}/v1`;
  env.AGENT_API_KEY = 'preview-mock-key';
  env.AGENT_MODEL = 'mock-model';
}

const server = spawn(process.execPath, ['apps/workspace/src/main.ts'], { cwd: root, stdio: 'inherit', env });
children.push(server);
server.on('exit', (code) => {
  if (!stopping) {
    console.error(`preview: the server exited${code ? ` with code ${code}` : ''}`);
    stop(code ?? 1);
  }
});

const url = `http://127.0.0.1:${opts.port}/`;
const deadline = Date.now() + 60_000;
let ready = false;
while (!stopping && Date.now() < deadline) {
  try {
    const res = await fetch(`${url}ready`);
    if (res.ok) {
      ready = true;
      break;
    }
  } catch {
    // not up yet
  }
  await Bun.sleep(300);
}
if (!ready && !stopping) {
  console.error('preview: the server did not become ready within 60 seconds');
  stop(1);
}

console.log('');
console.log(`Review stand ready: ${url}`);
console.log(`MCP (Streamable HTTP): ${url.replace(/\/$/, '')}/mcp`);
console.log(`MCP (stdio): bun run mess-arch -- mcp -- --workspace ${join(dataDir, 'workspace')}`);
console.log(`Fixture data (throwaway copy): ${join(dataDir, 'workspace')}`);
console.log(`preview: started from commit ${startCommit}${opts.keepData ? ' (--keep-data)' : ''}`);
if (opts.mockAgent) console.log('Agent: mock model (keywords: echo, propose, slow, fail401, fail500, empty)');
else console.log('Agent: off (restart with --mock-agent to try the agent dock)');
console.log('Press Ctrl+C to stop.');
