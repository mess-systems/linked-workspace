import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

await esbuild.build({
  entryPoints: [join(root, 'packages/arch-render/src/headless/browser-entry.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'ArchDiagramHeadless',
  outfile: join(root, 'dist/arch-diagram-headless.iife.js'),
  platform: 'browser',
});

console.log('bundled dist/arch-diagram-headless.iife.js');
