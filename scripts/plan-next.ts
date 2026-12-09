#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Generate docs/plan/NEXT.md with the factory pipeline-checks generator.
 * lw-chg-021 close-out / lesson L-018: one generator for the project and CI,
 * so `plan --check` and `plan:next` can never disagree.
 *
 * Usage:
 *   bun scripts/plan-next.ts           # rewrite docs/plan/NEXT.md
 *   bun scripts/plan-next.ts --check   # exit 1 if docs/plan/NEXT.md is stale
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const check = process.argv.slice(2).includes('--check');
const bin = join(import.meta.dir, '..', 'tools', 'pipeline-checks', 'bin', 'pipeline-checks.ts');
const res = spawnSync(process.execPath, [bin, 'plan', check ? '--check' : '--write'], { stdio: 'inherit' });
process.exit(res.status ?? 1);
