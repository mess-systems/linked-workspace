// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { loadArchProject, archElementTypeSchema } from '@linked-workspace/arch-core';
import { loadTypeCatalog } from '@linked-workspace/arch-core';
import { resolveRenderModel } from './render-view.js';

const change = 'lw-chg-035-archimate4-grouping-requirements';
const types = ['STAKEHOLDER', 'REQUIREMENT', 'PLATEAU', 'WORK_PACKAGE', 'CAPABILITY', 'PROCESS'];
const elements = types.map(type => ({ id: type, type, name: type }));
const viewNodes = types.map((elementId, i) => ({ elementId, x: i * 220, y: 0 }));
const views = ['motivation', 'solution', 'groupings', 'roadmap'].map(id => ({ id, name: id, viewNodes, viewEdges: [] }));
const project = loadArchProject(JSON.stringify({ name: 'Pilot', elements, views, relations: [] }));

describe(change, () => {
  it(`[${change}/AC-1] validates and renders new types`, () => {
    expect(resolveRenderModel(project).nodes.map(n => n.type)).toEqual(types);
  });
  it(`[${change}/AC-2] names removed types`, () => {
    for (const type of ['BUSINESS_ROLE', 'APPLICATION_PROCESS', 'CONTRACT', 'GAP']) {
      expect(() => archElementTypeSchema.parse(type)).toThrow(type);
    }
  });
  it(`[${change}/AC-3] reads another vocabulary without merging defaults`, () => {
    const active = loadTypeCatalog({ elements: { CUSTOM: { aspect: 'common', label: 'Custom' } },
      relations: { LINK: { label: 'Link', flow: 'data' } } });
    expect(Object.keys(active.elements)).toEqual(['CUSTOM']);
  });
  it(`[${change}/AC-4] retires the former catalog`, () => {
    expect(existsSync('metamodel/archimate-3.2.json')).toBe(false);
  });
  it(`[${change}/AC-5] renders each pilot view by id`, () => {
    for (const v of views) expect(resolveRenderModel(project, v.id).nodes).toHaveLength(types.length);
  });
});
