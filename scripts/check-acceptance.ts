#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/** Check acceptance scenario format in every OpenSpec change. Usage: bun run check:acceptance */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkChange, isProposalOnlyExempt } from './check-acceptance-lib.js';
import { parseProposal } from './plan-next-lib.js';

const root = join(import.meta.dir, '..');
const changesDir = join(root, 'openspec', 'changes');

function collect(): string[] {
  const problems: string[] = [];
  for (const entry of readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive') continue;
    const changeDir = join(changesDir, entry.name);
    const specsDir = join(changeDir, 'specs');
    const specs: Record<string, string> = {};
    if (existsSync(specsDir)) {
      for (const cap of readdirSync(specsDir, { withFileTypes: true })) {
        const file = join(specsDir, cap.name, 'spec.md');
        if (cap.isDirectory() && existsSync(file)) specs[`${cap.name}/spec.md`] = readFileSync(file, 'utf8');
      }
    }
    const proposalPath = join(changeDir, 'proposal.md');
    let status: string | null = null;
    if (existsSync(proposalPath)) {
      try {
        status = parseProposal(entry.name, readFileSync(proposalPath, 'utf8')).status;
      } catch {
        status = null;
      }
    }
    const hasSpecDeltas = Object.keys(specs).length > 0;
    const hasTasks = existsSync(join(changeDir, 'tasks.md'));
    if (isProposalOnlyExempt(status, hasSpecDeltas, hasTasks)) {
      console.log(`check-acceptance: skip ${entry.name} (proposal-only, status proposed)`);
      continue;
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
