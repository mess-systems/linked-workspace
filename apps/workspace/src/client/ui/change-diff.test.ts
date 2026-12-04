// SPDX-License-Identifier: AGPL-3.0-only
// L-07 unit: project diff used by the save-history panel.
import { describe, expect, it } from 'vitest';
import { parseArchProjectValue, type ArchProject } from '@linked-workspace/arch-core';
import { diffArchProjects, diffRenderViews } from './change-diff.js';

const base = parseArchProjectValue({
  name: 'm',
  elements: [
    { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
    { id: 'b', type: 'SYSTEM_SOFTWARE', name: 'B' },
  ],
  relations: [{ id: 'r1', type: 'ACCESS', source: 'a', target: 'b' }],
  views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
});

describe('L-07 diffArchProjects', () => {
  it('reports added / changed / removed elements and relations', () => {
    const next: ArchProject = parseArchProjectValue({
      name: 'm',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A2' }, // changed (name)
        { id: 'c', type: 'APPLICATION_SERVICE', name: 'C' }, // added
      ],
      relations: [], // r1 removed
      views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
    });
    const d = diffArchProjects(base, next);
    expect(d.elements.added.map((e) => e.id)).toEqual(['c']);
    expect(d.elements.changed.map((e) => e.id)).toEqual(['a']);
    expect(d.elements.removed.map((e) => e.id)).toEqual(['b']);
    expect(d.relations.removed.map((r) => r.id)).toEqual(['r1']);
    expect(d.relations.added).toHaveLength(0);
  });

  it('identical projects produce an empty diff', () => {
    const d = diffArchProjects(base, base);
    expect(d.elements.added).toHaveLength(0);
    expect(d.elements.changed).toHaveLength(0);
    expect(d.elements.removed).toHaveLength(0);
  });
});

describe('diffRenderViews (draft banner reuse)', () => {
  it('counts added+changed+removed nodes and edges', () => {
    const cur = { nodes: [{ id: 'n1', type: 'APPLICATION_COMPONENT', title: 'A', subtitle: '', x: 0, y: 0 }], edges: [] } as never;
    const next = {
      nodes: [
        { id: 'n1', type: 'APPLICATION_COMPONENT', title: 'A2', subtitle: '', x: 0, y: 0 },
        { id: 'n2', type: 'SYSTEM_SOFTWARE', title: 'B', subtitle: '', x: 5, y: 5 },
      ],
      edges: [],
    } as never;
    const d = diffRenderViews(cur, next);
    expect(d.nodes.changed.map((n) => n.id)).toEqual(['n1']);
    expect(d.nodes.added.map((n) => n.id)).toEqual(['n2']);
  });
});
