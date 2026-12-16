// SPDX-License-Identifier: AGPL-3.0-only
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkChange, collectChangeProblems, isProposalOnlyExempt, parseScenarios } from './check-acceptance-lib.js';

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
    const { problems } = collectChangeProblems(join(root, 'openspec', 'changes'));
    expect(problems).toEqual([]);
  });
});

describe('collectChangeProblems repository walk', () => {
  const proposalOnly = [
    '# Proposal',
    '',
    '## Why',
    '',
    'Fixture change.',
    '',
    '## Traceability',
    '',
    '- Status: proposed',
    '- Requirements: none',
    '- Design: none',
    '- Milestone: none',
    '- Issues: none',
    '',
  ].join('\n');

  function makeChangesDir(): string {
    const dir = mkdtempSync(join(tmpdir(), 'lw-check-acceptance-'));
    mkdirSync(join(dir, 'lw-chg-900-proposal-only'), { recursive: true });
    writeFileSync(join(dir, 'lw-chg-900-proposal-only', 'proposal.md'), proposalOnly);
    mkdirSync(join(dir, 'lw-chg-901-broken', 'specs', 'a'), { recursive: true });
    writeFileSync(join(dir, 'lw-chg-901-broken', 'proposal.md'), proposalOnly.replace('proposed', 'approved'));
    writeFileSync(
      join(dir, 'lw-chg-901-broken', 'specs', 'a', 'spec.md'),
      '#### Scenario: no id\n\n- **WHEN** x\n- **THEN** y\n',
    );
    mkdirSync(join(dir, 'archive', '2026-01-01-lw-chg-902-old'), { recursive: true });
    writeFileSync(join(dir, 'archive', '2026-01-01-lw-chg-902-old', 'proposal.md'), proposalOnly);
    return dir;
  }

  it('skips proposal-only changes and archive/, reports real problems', () => {
    // This is the test the skip must fail when it is removed from
    // collectChangeProblems: the proposal-only fixture would then be reported
    // with "no scenarios" and the assertions below would not hold.
    const dir = makeChangesDir();
    try {
      const { problems, skipped } = collectChangeProblems(dir);
      expect(skipped).toEqual(['lw-chg-900-proposal-only']);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('lw-chg-901-broken');
      expect(problems[0]).toContain('AC-<n>');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
