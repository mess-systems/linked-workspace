#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/** Check acceptance scenario format in every OpenSpec change. Usage: bun run check:acceptance */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkChange } from './check-acceptance-lib.js';

const root = join(import.meta.dir, '..');
const changesDir = join(root, 'openspec', 'changes');

function collect(): string[] {
  const problems: string[] = [];
  for (const entry of readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive') continue;
    const specsDir = join(changesDir, entry.name, 'specs');
    const specs: Record<string, string> = {};
    if (existsSync(specsDir)) {
      for (const cap of readdirSync(specsDir, { withFileTypes: true })) {
        const file = join(specsDir, cap.name, 'spec.md');
        if (cap.isDirectory() && existsSync(file)) specs[`${cap.name}/spec.md`] = readFileSync(file, 'utf8');
      }
    }
    problems.push(...checkChange(entry.name, specs));
  }
  return problems;
}

const problems = collect();
if (problems.length > 0) {
  console.error('check-acceptance: FAILED');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log('check-acceptance: ok');
