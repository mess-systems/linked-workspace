#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Copy self-hosted brand fonts from @fontsource packages into apps/workspace/public/fonts.
 * Run after `bun install`. Fonts are SIL OFL 1.1 (see brand NOTICE / package licences).
 */
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(repoRoot, 'apps/workspace/public/fonts');

async function findFilesDir(pkg: string): Promise<string> {
  const root = join(repoRoot, 'node_modules');
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop()!;
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      continue;
    }
    if (dir.endsWith(`${pkg}/files`) || dir.endsWith(`${pkg.replace('/', '+')}/files`)) {
      return dir;
    }
    // bun nests under .bun/@fontsource+name@version/node_modules/@fontsource/name/files
    for (const name of entries) {
      if (name === 'files' && dir.includes(pkg.split('/').pop()!)) {
        return join(dir, 'files');
      }
      if (name === 'node_modules' || name.startsWith('@') || name.includes('fontsource') || name === '.bun') {
        stack.push(join(dir, name));
      } else if (dir.includes('fontsource') || dir.includes('.bun')) {
        stack.push(join(dir, name));
      }
    }
  }
  throw new Error(`Could not find files/ for ${pkg}; run bun install`);
}

async function copyNamed(dir: string, names: string[]): Promise<void> {
  for (const name of names) {
    await copyFile(join(dir, name), join(outDir, name));
    console.log('copied', name);
  }
}

await mkdir(outDir, { recursive: true });
const plexSans = await findFilesDir('@fontsource/ibm-plex-sans');
const plexMono = await findFilesDir('@fontsource/ibm-plex-mono');
const noto = await findFilesDir('@fontsource/noto-sans-sc');
await copyNamed(plexSans, [
  'ibm-plex-sans-latin-400-normal.woff2',
  'ibm-plex-sans-latin-500-normal.woff2',
  'ibm-plex-sans-latin-600-normal.woff2',
]);
await copyNamed(plexMono, [
  'ibm-plex-mono-latin-400-normal.woff2',
  'ibm-plex-mono-latin-500-normal.woff2',
]);
await copyNamed(noto, [
  'noto-sans-sc-chinese-simplified-400-normal.woff2',
  'noto-sans-sc-chinese-simplified-700-normal.woff2',
]);
