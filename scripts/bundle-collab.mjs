import * as esbuild from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDist = join(root, 'dist/arch-diagram-workspace.iife.js');
const outWs = join(root, 'apps/workspace/dist/arch-diagram-workspace.iife.js');

await esbuild.build({
  entryPoints: [join(root, 'apps/workspace/src/client/main.ts')],
  bundle: true,
  format: 'iife',
  outfile: outDist,
  platform: 'browser',
  /** One Yjs module graph — duplicate copies break Y.Map integration (see yjs#438). */
  alias: {
    yjs: join(root, 'node_modules/yjs/dist/yjs.mjs'),
  },
  // Packages are marked sideEffects:false so esbuild tree-shakes node-only
  // re-exports (io, targets) out of the browser bundle. No node: externals here:
  // a browser IIFE must never contain a require/import of a node builtin.
  // __LW_TEST_HOOK__ is a compile-time flag: the window.__lw e2e hook exists only
  // in test builds (LW_TEST_HOOK=1 bun run build, used by test:e2e); esbuild
  // substitutes the constant and drops the dead branch in production bundles.
  define: {
    __LW_TEST_HOOK__: process.env.LW_TEST_HOOK === '1' ? 'true' : 'false',
  },
  // Minify also gives us dead-branch elimination: with __LW_TEST_HOOK__=false
  // the window.__lw assignment is removed from the production bundle entirely.
  minify: true,
});

await mkdir(dirname(outWs), { recursive: true });
await copyFile(outDist, outWs);

console.log('bundled dist/arch-diagram-workspace.iife.js');
console.log('copied apps/workspace/dist/arch-diagram-workspace.iife.js');
