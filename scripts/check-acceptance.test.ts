// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkChange, isProposalOnlyExempt, parseScenarios } from './check-acceptance-lib.js';
import { parseProposal } from './plan-next-lib.js';

const good = `# Spec

### Requirement: X

#### Scenario: AC-1 First thing

- **WHEN** a user does a thing
- **THEN** something happens
- **AND** something else happens

#### Scenario: AC-2 Second thing

- **WHEN** a user does another thing
- **THEN** it is visible
`;

describe('check-acceptance', () => {
  it('parses ids and bullets', () => {
    const s = parseScenarios(good);
    expect(s.map((x) => x.id)).toEqual([1, 2]);
    expect(s.every((x) => x.hasWhen && x.hasThen)).toBe(true);
  });

  it('accepts a well formed change', () => {
    expect(checkChange('lw-chg-900-example', { 'a/spec.md': good })).toEqual([]);
  });

  it('requires an id in the heading', () => {
    const text = good.replace('AC-1 First thing', 'First thing');
    const problems = checkChange('lw-chg-900-example', { 'a/spec.md': text });
    expect(problems.some((p) => p.includes('AC-<n>'))).toBe(true);
  });

  it('rejects a duplicate id, also across capabilities', () => {
    const problems = checkChange('lw-chg-900-example', { 'a/spec.md': good, 'b/spec.md': good });
    expect(problems.some((p) => p.includes('already used'))).toBe(true);
  });

  it('requires WHEN and THEN', () => {
    const text = '#### Scenario: AC-1 Only when\n\n- **WHEN** a user acts\n';
    const problems = checkChange('lw-chg-900-example', { 'a/spec.md': text });
    expect(problems.some((p) => p.includes('THEN'))).toBe(true);
  });

  it('requires at least one scenario', () => {
    expect(checkChange('lw-chg-900-example', { 'a/spec.md': '# nothing\n' })).toEqual(['lw-chg-900-example: no scenarios']);
  });

  it('skips a proposal-only change with status proposed', () => {
    expect(isProposalOnlyExempt('proposed', false, false)).toBe(true);
    expect(checkChange('lw-chg-900-example', {})).toEqual(['lw-chg-900-example: no scenarios']);
  });

  it('does not skip proposed when specs or tasks exist', () => {
    expect(isProposalOnlyExempt('proposed', true, false)).toBe(false);
    expect(isProposalOnlyExempt('proposed', false, true)).toBe(false);
    expect(checkChange('lw-chg-900-example', { 'a/spec.md': '# nothing\n' })).toEqual([
      'lw-chg-900-example: no scenarios',
    ]);
  });

  it('does not skip approved proposal-only changes', () => {
    expect(isProposalOnlyExempt('approved', false, false)).toBe(false);
    expect(checkChange('lw-chg-900-example', {})).toEqual(['lw-chg-900-example: no scenarios']);
  });

  it('passes for every change in the repository', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const changes = join(root, 'openspec', 'changes');
    const problems: string[] = [];
    for (const e of readdirSync(changes, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name === 'archive') continue;
      const changeDir = join(changes, e.name);
      const specs: Record<string, string> = {};
      const dir = join(changeDir, 'specs');
      if (existsSync(dir)) {
        for (const cap of readdirSync(dir, { withFileTypes: true })) {
          const f = join(dir, cap.name, 'spec.md');
          if (cap.isDirectory() && existsSync(f)) specs[`${cap.name}/spec.md`] = readFileSync(f, 'utf8');
        }
      }
      const proposalPath = join(changeDir, 'proposal.md');
      let status: string | null = null;
      if (existsSync(proposalPath)) {
        try {
          status = parseProposal(e.name, readFileSync(proposalPath, 'utf8')).status;
        } catch {
          status = null;
        }
      }
      const hasSpecDeltas = Object.keys(specs).length > 0;
      const hasTasks = existsSync(join(changeDir, 'tasks.md'));
      if (isProposalOnlyExempt(status, hasSpecDeltas, hasTasks)) continue;
      problems.push(...checkChange(e.name, specs));
    }
    expect(problems).toEqual([]);
  });
});
