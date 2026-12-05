// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkChange, parseScenarios } from './check-acceptance-lib.js';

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

  it('exempts only the id rule for a legacy change', () => {
    const noId = good.replace(/AC-\d /g, '');
    expect(checkChange('lw-chg-001-inspector', { 'a/spec.md': noId })).toEqual([]);
    const noThen = noId.replace(/- \*\*THEN\*\*.*\n/g, '');
    expect(checkChange('lw-chg-001-inspector', { 'a/spec.md': noThen }).length).toBeGreaterThan(0);
  });

  it('passes for every change in the repository', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const changes = join(root, 'openspec', 'changes');
    const problems: string[] = [];
    for (const e of readdirSync(changes, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name === 'archive') continue;
      const specs: Record<string, string> = {};
      const dir = join(changes, e.name, 'specs');
      if (existsSync(dir)) {
        for (const cap of readdirSync(dir, { withFileTypes: true })) {
          const f = join(dir, cap.name, 'spec.md');
          if (cap.isDirectory() && existsSync(f)) specs[`${cap.name}/spec.md`] = readFileSync(f, 'utf8');
        }
      }
      problems.push(...checkChange(e.name, specs));
    }
    expect(problems).toEqual([]);
  });
});
