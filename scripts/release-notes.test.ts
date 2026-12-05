// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  OTHER_TITLE,
  categoryOf,
  renderReleaseNotes,
  requirementIds,
  type PullRequest,
} from './release-notes-lib.js';

const pr = (number: number, title: string, labels: string[], body = ''): PullRequest => ({
  number,
  title,
  url: `https://github.com/mess-systems/linked-workspace/pull/${number}`,
  body,
  labels: labels.map((name) => ({ name })),
});

describe('release notes', () => {
  it('reads requirement ids and ignores template comments', () => {
    const body = '<!-- example: LW-FR-EDT-001 -->\nRequirements: LW-FR-EDT-009, LW-NFR-TST-005, LW-FR-EDT-009';
    expect(requirementIds(body)).toEqual(['LW-FR-EDT-009', 'LW-NFR-TST-005']);
    expect(requirementIds('nothing here')).toEqual([]);
  });

  it('picks the first matching category and falls back to Other changes', () => {
    expect(categoryOf(pr(1, 'a', ['bug']))).toBe('Fixes');
    expect(categoryOf(pr(2, 'b', ['feature', 'docs']))).toBe('Features');
    expect(categoryOf(pr(3, 'c', ['feature', 'breaking']))).toBe('Breaking changes');
    expect(categoryOf(pr(4, 'd', []))).toBe(OTHER_TITLE);
  });

  it('groups pull requests by requirement and lists the rest by category', () => {
    const text = renderReleaseNotes('v0.2.0', [
      pr(12, 'Read-only mode', ['feature'], 'Requirements: LW-FR-EDT-009'),
      pr(10, 'Inspector fields', ['feature'], 'Requirements: LW-FR-EDT-006, LW-FR-EDT-009'),
      pr(11, 'Fix toast overlap', ['fix']),
      pr(13, 'Update docs', ['docs', 'skip-release-notes']),
      pr(14, 'Mystery change', []),
    ]);
    expect(text).toContain('# Release notes v0.2.0 (draft)');
    expect(text).toContain('Generated from 4 merged pull requests');
    const r009 = text.slice(text.indexOf('### LW-FR-EDT-009'));
    expect(r009.indexOf('#10')).toBeLessThan(r009.indexOf('#12'));
    expect(text).toContain('### LW-FR-EDT-006');
    expect(text).toContain('### Fixes\n\n- Fix toast overlap');
    expect(text).not.toContain('Update docs');
    expect(text).toContain('Pull requests without a type label: #14.');
  });

  it('says so when nothing names a requirement', () => {
    const text = renderReleaseNotes('v0.2.0', [pr(1, 'Only a fix', ['fix'])]);
    expect(text).toContain('No pull request names a requirement id.');
  });

  it('keeps .github/release.yml in step with the categories', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const lines = readFileSync(join(root, '.github', 'release.yml'), 'utf8').split('\n');
    const parsed: Array<{ title: string; labels: string[] }> = [];
    let inLabels = false;
    for (const l of lines) {
      const t = /^\s+- title:\s*(.+)$/.exec(l);
      if (t) {
        parsed.push({ title: t[1]!.trim(), labels: [] });
        inLabels = false;
      } else if (/^\s+labels:\s*$/.test(l)) inLabels = true;
      else if (inLabels) {
        const item = /^\s+-\s*"?([^"]+)"?\s*$/.exec(l);
        if (item && parsed.length > 0) parsed[parsed.length - 1]!.labels.push(item[1]!.trim());
      }
    }
    const expected = [...CATEGORIES.map((c) => ({ title: c.title, labels: [...c.labels] })), { title: OTHER_TITLE, labels: ['*'] }];
    expect(parsed).toEqual(expected);
  });
});
