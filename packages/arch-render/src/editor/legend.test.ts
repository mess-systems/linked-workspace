// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { RenderView } from '@linked-workspace/arch-core';
import { computeLegendModel } from './legend.js';
import { resolvePresentation } from './theme.js';

describe('computeLegendModel', () => {
  it('lists used element types and edge flows, skipping GROUPING frames', () => {
    const spec: RenderView = {
      nodes: [
        { id: 'a', type: 'APPLICATION_COMPONENT', title: 'A', subtitle: '', x: 0, y: 0 },
        { id: 'b', type: 'NODE', title: 'B', subtitle: '', x: 200, y: 0 },
        { id: 'g', type: 'GROUPING', title: 'G', subtitle: '', x: -20, y: -20 },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b', label: '', relationType: 'SERVING' },
        { id: 'e2', source: 'b', target: 'a', label: '', flow: 'async' },
      ],
    };
    const model = computeLegendModel(spec, resolvePresentation());
    expect(model.types.map((t) => t.label)).not.toContain('Grouping');
    expect(model.types).toHaveLength(2);
    for (const t of model.types) expect(t.color).toMatch(/^#/);
    expect(model.flows.map((f) => f.flow).sort()).toEqual(['async', 'read']);
  });

  it('prefers explicit node stroke colors over aspect defaults', () => {
    const spec: RenderView = {
      nodes: [
        {
          id: 'a',
          type: 'APPLICATION_COMPONENT',
          title: 'A',
          subtitle: '',
          x: 0,
          y: 0,
          strokeColor: '#123456',
        },
      ],
      edges: [],
    };
    const model = computeLegendModel(spec, resolvePresentation());
    expect(model.types[0]?.color).toBe('#123456');
  });
});
