// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it } from 'vitest';
import { effectiveRequirements, parseArchProjectValue } from '@linked-workspace/arch-core';
import { resolveRenderModel } from '@linked-workspace/arch-render';
import { validateOperations } from './canvas-ops.js';

const project = parseArchProjectValue({
  name: 'Pilot',
  elements: [
    { id: 'api', type: 'SERVICE', name: 'API' },
    { id: 'g', type: 'GROUPING', name: 'Apps', memberIds: ['api'] },
    { id: 'parent', type: 'GROUPING', name: 'Platform', memberIds: ['g'] },
    { id: 'r', type: 'REQUIREMENT', name: 'Policy' },
  ],
  relations: ['parent', 'g', 'api'].map(source => ({ id: source + '-r', type: 'AGGREGATION', source, target: 'r' })),
  views: ['one', 'two'].map((id, i) => ({ id, name: id, viewNodes: [{ elementId: 'api', x: 200 * i, y: 0 }], viewEdges: [] })),
});

it('[lw-chg-035-archimate4-grouping-requirements/AC-6] combines direct and inherited sources without copying', () => {
  expect(effectiveRequirements(project, 'api')).toMatchObject([
    { id: 'r', sources: [{ groupingId: 'parent' }, { groupingId: 'g' }, {}] },
  ]);
});
it('[lw-chg-035-archimate4-grouping-requirements/AC-7] draws both group frames on each view', () => {
  for (const v of project.views) {
    expect(resolveRenderModel(project, v.id).nodes.map(n => n.id)).toEqual(['parent', 'g', 'api']);
    expect(v.viewNodes).toHaveLength(1);
  }
});
it('[lw-chg-035-archimate4-grouping-requirements/AC-8] rejects a cyclic proposal before storage', () => {
  expect(validateOperations(project, 'two', [{ op: 'update_element', ref: 'g', set: { memberIds: ['parent'] } }]))
    .toMatchObject({ ok: false, errors: [{ details: { code: 'GROUPING_CYCLE' } }] });
});
