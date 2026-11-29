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
});

await mkdir(dirname(outWs), { recursive: true });
await copyFile(outDist, outWs);

console.log('bundled dist/arch-diagram-workspace.iife.js');
console.log('copied apps/workspace/dist/arch-diagram-workspace.iife.js');
