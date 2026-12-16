#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/** Check acceptance scenario format in every OpenSpec change. Usage: bun run check:acceptance */
import { join } from 'node:path';
import { collectChangeProblems } from './check-acceptance-lib.js';

const root = join(import.meta.dir, '..');
const { problems, skipped } = collectChangeProblems(join(root, 'openspec', 'changes'));
for (const name of skipped) console.log(`check-acceptance: skip ${name} (proposal-only, status proposed)`);
if (problems.length > 0) {
  console.error('check-acceptance: FAILED');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log('check-acceptance: ok');
