// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it } from 'vitest';
import { bindRequirements, effectiveRequirements, parseArchProjectValue } from '@linked-workspace/arch-core';
import { readRequirements } from './requirements.js';

const files = new Map([
  ['profiles/classes/pilot.yaml', 'id: pilot\nincludes: [base@1.0]'],
  ['profiles/sets/base.yaml', 'id: base\nversion: 1.0.1\nitems: [{id: T-IAM-008}]'],
  ['catalog/iam/T-IAM-008.md', '---\nid: T-IAM-008\ntitle: Review\nlevel: MUST\nstatus: proposed\n---\nPrivate body'],
]);
const project = parseArchProjectValue({
  name: 'Pilot', views: [{ id: 'v', name: 'View', viewNodes: [], viewEdges: [] }],
  elements: [{ id: 'api', name: 'API', type: 'SERVICE' },
    { id: 'g', name: 'Group', type: 'GROUPING', memberIds: ['api'] }], relations: [],
});
const input = readRequirements(files, 'pilot', ['g']);

it('[lw-chg-035-archimate4-grouping-requirements/AC-10] resolves versioned includes and module sources', () => {
  const draft = bindRequirements(project, input);
  expect(effectiveRequirements(draft, 'api')).toMatchObject([{
    properties: { mode: 'inherit', requirementId: 'T-IAM-008' },
    sources: [{ groupingId: 'g', module: 'pilot' }],
  }]);
  expect(JSON.stringify(draft)).not.toContain('Private body');
  expect(project.relations).toHaveLength(0);
});
it('[lw-chg-035-archimate4-grouping-requirements/AC-11] carries adoption and waiver details', () => {
  const waiver = 'items: [{id: T-IAM-008, mode: waive, reason: Demo, owner: Reviewer, review: 2027-05-01}]';
  const draft = bindRequirements(project, readRequirements(files, 'base', ['api'], waiver));
  expect(effectiveRequirements(draft, 'api')[0].properties).toMatchObject({
    mode: 'waive', reason: 'Demo', owner: 'Reviewer', review: '2027-05-01',
  });
});
it('[lw-chg-035-archimate4-grouping-requirements/AC-12] re-import proposes a change without replacing the base', () => {
  const base = bindRequirements(project, input);
  const change = structuredClone(input);
  change.items[0].title = 'Updated';
  const draft = bindRequirements(base, change);
  expect(effectiveRequirements(base, 'api')[0].name).toBe('Review');
  expect(effectiveRequirements(draft, 'api')[0].name).toBe('Updated');
  expect(draft.relations).toEqual(base.relations);
});
it('[lw-chg-035-archimate4-grouping-requirements/AC-13] rejects missing references together', () => {
  expect(() => readRequirements(files, 'pilot', ['api'], 'items: [{id: T-A-001}, {id: T-B-002}]'))
    .toThrow('T-A-001, T-B-002');
});
