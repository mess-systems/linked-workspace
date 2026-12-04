// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One-command local development: watch the client bundle and run the server with
 * reload. No external services, no auth. Usage: bun dev
 */
import * as esbuild from 'esbuild';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const ctx = await esbuild.context({
  entryPoints: [join(root, 'apps/workspace/src/client/main.ts')],
  bundle: true,
  format: 'iife',
  outfile: join(root, 'dist/arch-diagram-workspace.iife.js'),
  platform: 'browser',
  // One Yjs module graph — duplicate copies break Y.Map integration (yjs#438).
  alias: { yjs: join(root, 'node_modules/yjs/dist/yjs.mjs') },
  logLevel: 'info',
});
await ctx.watch();

const server = spawn('bun', ['--watch', 'apps/workspace/src/main.ts'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

async function shutdown(): Promise<void> {
  await ctx.dispose();
  server.kill('SIGTERM');
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => {
  void ctx.dispose().then(() => process.exit(code ?? 0));
});
