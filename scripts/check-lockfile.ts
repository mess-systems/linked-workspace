#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Check bun.lock hygiene (see check-lockfile-lib.ts).
 *
 * Usage:
 *   bun run check:lockfile                    # structure and hosts only
 *   bun run check:lockfile -- --base origin/main
 *
 * Without --base, the base is origin/$GITHUB_BASE_REF when that variable is set (pull request CI).
 * With a base, the script also prints which packages were added or removed, so a dependency change
 * can be compared with what the task intended. Only drift (same version, different artifact) fails.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLockfile } from './check-lockfile-lib.js';

const root = join(import.meta.dir, '..');
const args = process.argv.slice(2);
const flag = args.indexOf('--base');
let baseRef = flag >= 0 ? args[flag + 1] : undefined;
if (!baseRef && process.env.GITHUB_BASE_REF) baseRef = `origin/${process.env.GITHUB_BASE_REF}`;

let baseText: string | undefined;
if (baseRef) {
  const res = spawnSync('git', ['-C', root, 'show', `${baseRef}:bun.lock`], { encoding: 'utf8' });
  if (res.status === 0) baseText = res.stdout;
  else console.log(`check-lockfile: no bun.lock at ${baseRef}; skipping the base comparison`);
}

const report = checkLockfile(readFileSync(join(root, 'bun.lock'), 'utf8'), baseText);

if (report.diff && (report.diff.added.length > 0 || report.diff.removed.length > 0)) {
  console.log(`check-lockfile: changes against ${baseRef}`);
  for (const i of report.diff.added) console.log(`  + ${i}`);
  for (const i of report.diff.removed) console.log(`  - ${i}`);
}

if (report.problems.length > 0) {
  console.error('check-lockfile: FAILED');
  for (const p of report.problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`check-lockfile: ok${baseText !== undefined ? ` (compared with ${baseRef})` : ''}`);
