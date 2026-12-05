#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Generate docs/plan/NEXT.md from docs/design/index.yaml and openspec/changes/*.
 *
 * Usage:
 *   bun scripts/plan-next.ts           # rewrite docs/plan/NEXT.md
 *   bun scripts/plan-next.ts --check   # exit 1 if docs/plan/NEXT.md is stale or inputs are invalid
 *
 * Offline and deterministic: no network, no timestamps.
 */
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProposal, renderNext, validateIndex, type Change, type DesignIndex } from './plan-next-lib.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const indexPath = join(repoRoot, 'docs/design/index.yaml');
const changesDir = join(repoRoot, 'openspec/changes');
const target = join(repoRoot, 'docs/plan/NEXT.md');

const index = Bun.YAML.parse(await readFile(indexPath, 'utf8')) as DesignIndex;
const problems = validateIndex(index);

const changes: Change[] = [];
if (existsSync(changesDir)) {
  for (const name of readdirSync(changesDir).sort()) {
    if (name === 'archive' || name.startsWith('.')) continue;
    const proposal = join(changesDir, name, 'proposal.md');
    if (!existsSync(proposal)) continue;
    try {
      const change = parseProposal(name, await readFile(proposal, 'utf8'));
      for (const id of change.designs) {
        if (!index.items.some((i) => i.id === id)) problems.push(`${name}: design ${id} is not in docs/design/index.yaml`);
      }
      changes.push(change);
    } catch (err) {
      problems.push((err as Error).message);
    }
  }
}

if (problems.length > 0) {
  console.error('plan-next: invalid inputs:\n- ' + problems.join('\n- '));
  process.exit(1);
}

const next = renderNext(index, changes);
const current = existsSync(target) ? await readFile(target, 'utf8') : '';

if (checkOnly) {
  if (current !== next) {
    console.error('plan-next: docs/plan/NEXT.md is stale. Run `bun run plan:next` and commit the result.');
    process.exit(1);
  }
  console.log('plan-next: docs/plan/NEXT.md is up to date.');
} else {
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, next);
  console.log(`plan-next: wrote docs/plan/NEXT.md (${changes.length} changes, ${index.items.length} designs).`);
}
