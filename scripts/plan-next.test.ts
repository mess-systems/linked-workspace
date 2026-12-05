// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { assess, parseProposal, renderNext, validateIndex, type DesignIndex } from './plan-next-lib.js';

const proposal = (status: string, issues = 'none yet') => `# Proposal

## Why

Bring the inspector to the requirement.

## Traceability

- Status: ${status}
- Requirements: LW-FR-EDT-006
- Design: LW-UI-004
- Milestone: v0.2.0
- Issues: ${issues}
`;

const index = (status: string, node: string | null = '37:436'): DesignIndex => ({
  items: [
    { id: 'LW-UI-004', title: 'Inspector', node, url: null, requirements: ['LW-FR-EDT-006'], status: status as never },
  ],
});

describe('plan-next', () => {
  it('parses the traceability section', () => {
    const c = parseProposal('lw-chg-001-inspector', proposal('proposed'));
    expect(c.status).toBe('proposed');
    expect(c.requirements).toEqual(['LW-FR-EDT-006']);
    expect(c.designs).toEqual(['LW-UI-004']);
    expect(c.milestone).toBe('v0.2.0');
    expect(c.issues).toEqual([]);
  });

  it('rejects an unknown status', () => {
    expect(() => parseProposal('x', proposal('ready'))).toThrow(/Status must be one of/);
  });

  it('blocks until change approved, design ready-for-dev and an issue exists', () => {
    const blocked = assess(parseProposal('x', proposal('proposed')), index('in-review'));
    expect(blocked.blockers).toEqual(['change not approved', 'LW-UI-004 is in-review, not ready-for-dev', 'no GitHub issue yet']);
    const ready = assess(parseProposal('x', proposal('approved', '#12')), index('ready-for-dev'));
    expect(ready.blockers).toEqual([]);
  });

  it('reports a design without a frame', () => {
    const a = assess(parseProposal('x', proposal('approved', '#12')), index('exploring', null));
    expect(a.blockers).toContain('LW-UI-004 has no Figma frame yet');
  });

  it('validates the index', () => {
    expect(validateIndex(index('in-review'))).toEqual([]);
    expect(validateIndex(index('in-review', null))).toEqual(['LW-UI-004: status in-review needs a Figma node']);
    expect(validateIndex(index('done'))).toContain('LW-UI-004: unknown status done');
  });

  it('renders deterministically and lists ready work', () => {
    const changes = [parseProposal('lw-chg-001-inspector', proposal('approved', '#12'))];
    const a = renderNext(index('ready-for-dev'), changes);
    expect(a).toBe(renderNext(index('ready-for-dev'), changes));
    expect(a).toContain('## Ready to implement');
    expect(a).toContain('[lw-chg-001-inspector](../../openspec/changes/lw-chg-001-inspector/proposal.md)');
    expect(a).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });
});
