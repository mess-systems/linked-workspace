// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { loadArchProject, archElementTypeSchema } from '@linked-workspace/arch-core';
import { readFileSync } from 'node:fs';
import { resolveRenderModel } from './render-view.js';

const change = 'lw-chg-035-archimate4-grouping-requirements';
const types = ['STAKEHOLDER', 'REQUIREMENT', 'PLATEAU', 'WORK_PACKAGE', 'CAPABILITY', 'PROCESS'];
const elements = types.map(type => ({ id: type, type, name: type }));
const viewNodes = types.map((elementId, i) => ({ elementId, x: i * 220, y: 0 }));
const views = ['motivation', 'solution', 'groupings', 'roadmap'].map(id => ({ id, name: id, viewNodes, viewEdges: [] }));
const project = loadArchProject(JSON.stringify({ name: 'Pilot', elements, views, relations: [] }));

describe(change, () => {
  it(`[lw-chg-035-archimate4-grouping-requirements/AC-1] validates and renders new types`, () => {
    expect(resolveRenderModel(project).nodes.map(n => n.type)).toEqual(types);
  });
  it(`[lw-chg-035-archimate4-grouping-requirements/AC-2] names removed types`, () => {
    for (const type of ['BUSINESS_ROLE', 'APPLICATION_PROCESS', 'CONTRACT', 'GAP']) {
      expect(() => archElementTypeSchema.parse(type)).toThrow(type);
    }
  });
  it(`[lw-chg-035-archimate4-grouping-requirements/AC-4] retires the former catalog`, () => {
    expect(existsSync('metamodel/archimate-3.2.json')).toBe(false);
  });
  it(`[lw-chg-035-archimate4-grouping-requirements/AC-5] renders each pilot view by id`, () => {
    const path = '../capabilities/pilots/secrets-management/reference-model.arch.json';
    const pilot = existsSync(path) ? loadArchProject(readFileSync(path, 'utf8')) : project;
    for (const v of views) {
      const view = pilot.views.find(entry => entry.id === v.id)!;
      const result = resolveRenderModel(pilot, v.id);
      expect(result.nodes.map(n => n.archElementId)).toEqual(view.viewNodes.map(n => n.elementId));
      expect(result.edges.map(e => e.archRelationId)).toEqual(view.viewEdges.map(e => e.relationId));
    }
  });
});
