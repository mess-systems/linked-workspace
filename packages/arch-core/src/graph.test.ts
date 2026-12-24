// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it } from 'vitest';
import { parseArchProjectValue } from './arch-project.js';
import { impactGraph } from './graph.js';

const project = parseArchProjectValue({
  name: 'Network',
  elements: ['a', 'b', 'c', 'd'].map(id => ({ id, name: id, type: 'NODE' })),
  relations: ['ab', 'ac', 'bc', 'cd'].map(id => ({ id, source: id[0], target: id[1], type: id === 'cd' ? 'FLOW' : 'SERVING' })),
  views: ['ab', 'cd'].map(id => ({ id, name: id, viewNodes: [...id].map((elementId, i) => ({ elementId, x: i * 250, y: 0 })),
    viewEdges: [{ relationId: id }] })),
});
it('[lw-chg-035-archimate4-grouping-requirements/AC-15] preserves connections between direct neighbors', () => {
  const { view } = impactGraph(project, 'a', 1);
  expect(view.viewNodes.map(n => n.elementId)).toEqual(['a', 'b', 'c']);
  expect(view.viewEdges.map(e => e.relationId)).toEqual(['ab', 'ac', 'bc']);
});
it('[lw-chg-035-archimate4-grouping-requirements/AC-16] includes remote connections and filters by type', () => {
  expect(impactGraph(project, 'a').visited.get('d')).toBe(2);
  expect(impactGraph(project, 'a', 3, 'both', new Set(['SERVING'])).visited.has('d')).toBe(false);
});
