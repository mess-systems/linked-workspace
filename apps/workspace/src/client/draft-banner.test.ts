// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { RenderEdge, RenderNode, RenderView } from '@linked-workspace/arch-core';
import { countProposalChanges, filterProposalToChanges, formatDraftBanner } from './draft-banner.js';

function node(id: string, x = 0, y = 0, title = id): RenderNode {
  return { id, x, y, width: 180, height: 57, title, type: 'APPLICATION_COMPONENT' } as RenderNode;
}

function edge(id: string, source: string, target: string, label = ''): RenderEdge {
  return { id, source, target, label, relationType: 'ACCESS' } as RenderEdge;
}

function view(nodes: RenderNode[], edges: RenderEdge[]): RenderView {
  return { nodes, edges };
}

describe('countProposalChanges', () => {
  it('proposal = whole view + 1 new node gives exactly 1 change', () => {
    const current = view([node('a', 0, 0, 'A'), node('b', 200, 0, 'B')], [edge('r1', 'a', 'b')]);
    const proposal = view(
      [node('a', 0, 0, 'A'), node('b', 200, 0, 'B'), node('c', 400, 0, 'C')],
      [edge('r1', 'a', 'b')],
    );
    expect(countProposalChanges(current, proposal)).toBe(1);
  });

  it('identical views give 0; moved node, renamed node, removed edge each count 1', () => {
    const current = view([node('a'), node('b')], [edge('r1', 'a', 'b')]);
    expect(countProposalChanges(current, view([node('a'), node('b')], [edge('r1', 'a', 'b')]))).toBe(0);
    expect(
      countProposalChanges(current, view([node('a', 50, 0), node('b')], [edge('r1', 'a', 'b')])),
    ).toBe(1);
    expect(
      countProposalChanges(current, view([node('a', 0, 0, 'A2'), node('b')], [edge('r1', 'a', 'b')])),
    ).toBe(1);
    expect(countProposalChanges(current, view([node('a'), node('b')], []))).toBe(1);
    expect(
      countProposalChanges(current, view([node('a'), node('b')], [edge('r1', 'a', 'b', 'HTTPS')])),
    ).toBe(1);
  });
});

describe('filterProposalToChanges', () => {
  it('keeps only added/changed elements', () => {
    const current = view([node('a', 0, 0, 'A'), node('b', 200, 0, 'B')], [edge('r1', 'a', 'b')]);
    const proposal = view(
      [node('a', 0, 0, 'A'), node('b', 200, 0, 'B'), node('c', 400, 0, 'C')],
      [edge('r1', 'a', 'b', 'HTTPS')],
    );
    const filtered = filterProposalToChanges(current, proposal);
    expect(filtered.nodes.map((n) => n.id)).toEqual(['c']);
    expect(filtered.edges.map((e) => e.id)).toEqual(['r1']);
  });
});

describe('formatDraftBanner', () => {
  it('interpolates {count}', () => {
    expect(formatDraftBanner(4, 'Draft from agent: {count} changes, not applied')).toBe(
      'Draft from agent: 4 changes, not applied',
    );
    expect(formatDraftBanner(1, 'Черновик агента: {count} change, не применено')).toBe(
      'Черновик агента: 1 change, не применено',
    );
  });
});
