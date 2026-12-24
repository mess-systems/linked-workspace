// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it } from 'vitest';
import { migrate } from '../../../metamodel/migrate.js';

it('converts frames, constraints and time layer types once without changing the input', () => {
  const model = {
    name: 'Pilot',
    elements: [{ id: 'r', name: 'Rule', type: 'CONSTRAINT' }], relations: [],
    views: [{ id: 'v', name: 'Main', viewNodes: [{ elementId: 'r', x: 30, y: 50 }], viewEdges: [],
      compositeSymbols: [{ id: 'g', layoutMode: 'frame' as const, domainLabel: 'Group',
        x: 0, y: 0, width: 300, height: 180, memberElementIds: ['r'] }] }],
    timeLayers: [{ id: 'future', label: 'Future', orderIndex: 1, relationDeltas: [],
      elementDeltas: [{ op: 'add' as const, element: { id: 'gap', name: 'Gap', type: 'GAP' } }] }],
  };
  const next = migrate(model);
  expect(next.elements).toMatchObject([{ type: 'REQUIREMENT', properties: { requirementKind: 'constraint' } },
    { type: 'GROUPING', memberIds: ['r'] }]);
  expect(next.timeLayers![0].elementDeltas[0]).toMatchObject({ element: { type: 'ASSESSMENT' } });
  expect(migrate(next)).toEqual(next);
  expect(model.elements[0].type).toBe('CONSTRAINT');
});
