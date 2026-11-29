#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sync mess.systems brand tokens into the workspace app.
 *
 * Usage:
 *   bun scripts/sync-brand-tokens.ts           # rewrite local copy from BRAND_DIR
 *   bun scripts/sync-brand-tokens.ts --check   # exit 1 if local copy differs
 *
 * BRAND_DIR defaults to ../brand (sibling of this repository).
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const brandDir = resolve(process.env.BRAND_DIR?.trim() || join(repoRoot, '..', 'brand'));
const sourceCss = join(brandDir, 'tokens', 'tokens.css');
const targets = [
  join(repoRoot, 'apps/workspace/src/styles/brand-tokens.css'),
  join(repoRoot, 'apps/workspace/public/styles/brand-tokens.css'),
];

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function brandCommit(): string {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: brandDir, encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Error(`Could not read brand commit in ${brandDir}: ${r.stderr || r.error}`);
  }
  return r.stdout.trim();
}

function wrap(body: string, commit: string): string {
  return [
    '/*',
    ' * Source: https://github.com/mess-systems/brand tokens/tokens.css',
    ` * Brand commit: ${commit}`,
    ' * Licence: CC BY 4.0 — attribution: «mess.systems, Pavel Evdokimov»',
    ' * Do not edit by hand — run: bun scripts/sync-brand-tokens.ts',
    ' */',
    '',
    body.replace(/\s+$/, '') + '\n',
  ].join('\n');
}

const body = await readFile(sourceCss, 'utf8');
const commit = brandCommit();
const next = wrap(body, commit);

let diverged = false;
for (const target of targets) {
  let current = '';
  try {
    current = await readFile(target, 'utf8');
  } catch {
    current = '';
  }
  if (sha256(current) !== sha256(next)) {
    diverged = true;
    if (checkOnly) {
      console.error(`brand tokens out of date: ${target}`);
    } else {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, next, 'utf8');
      console.log(`wrote ${target} (brand ${commit.slice(0, 12)})`);
    }
  } else if (!checkOnly) {
    console.log(`up to date: ${target}`);
  }
}

if (checkOnly && diverged) {
  console.error('Run: bun scripts/sync-brand-tokens.ts');
  process.exit(1);
}
if (checkOnly) {
  console.log('brand tokens match ../brand');
}
