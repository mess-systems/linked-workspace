// SPDX-License-Identifier: AGPL-3.0-only
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ARCHJSON_SCHEMA_URI,
  DEFAULT_VIEW_ID,
  archProjectSchema,
  findView,
  parseArchProject,
  parseArchProjectValue,
  stringifyArchProject,
} from './arch-project.js';
import { ARCH_ELEMENT_SEMANTICS, ARCH_RELATION_TYPES } from './schema/arch-types.js';
import { loadArchProject } from './schema/load.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../..');
const sampleFixture = join(repoRoot, 'tools/fixtures/arch-diagram/sample.archjson');

function minimalProject(): unknown {
  return {
    name: 'demo',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
      { id: 'b', type: 'DATA_OBJECT', name: 'B' },
    ],
    relations: [{ id: 'r1', type: 'ACCESS', source: 'a', target: 'b' }],
    views: [
      {
        id: 'default',
        name: 'Default',
        viewNodes: [
          { elementId: 'a', x: 0, y: 0 },
          { elementId: 'b', x: 200, y: 0 },
        ],
        viewEdges: [{ relationId: 'r1' }],
      },
    ],
  };
}

describe('arch-project schema', () => {
  it('parses a minimal valid project', () => {
    const project = parseArchProjectValue(minimalProject());
    expect(project.elements).toHaveLength(2);
    expect(project.views[0]!.viewNodes).toHaveLength(2);
  });

  it('rejects relation referencing missing element', () => {
    expect(() =>
      parseArchProjectValue({
        name: 'x',
        elements: [{ id: 'a', type: 'NODE', name: 'A' }],
        relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'ghost' }],
        views: [
          { id: 'default', name: 'Default', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] },
        ],
      }),
    ).toThrow(/missing target element/);
  });

  it('rejects duplicate view ids', () => {
    expect(() =>
      parseArchProjectValue({
        name: 'x',
        elements: [{ id: 'a', type: 'NODE', name: 'A' }],
        relations: [],
        views: [
          { id: 'dupe', name: 'First', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] },
          { id: 'dupe', name: 'Second', viewNodes: [{ elementId: 'a', x: 10, y: 10 }], viewEdges: [] },
        ],
      }),
    ).toThrow(/Duplicate view id/);
  });

  it('rejects viewEdge referencing missing relation', () => {
    expect(() =>
      parseArchProjectValue({
        name: 'x',
        elements: [{ id: 'a', type: 'NODE', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'Default',
            viewNodes: [{ elementId: 'a', x: 0, y: 0 }],
            viewEdges: [{ relationId: 'nope' }],
          },
        ],
      }),
    ).toThrow(/missing relation/);
  });

  it('rejects viewEdge whose endpoints do not match the relation element ids', () => {
    expect(() =>
      parseArchProjectValue({
        name: 'x',
        elements: [
          { id: 'a', type: 'NODE', name: 'A' },
          { id: 'b', type: 'NODE', name: 'B' },
          { id: 'c', type: 'NODE', name: 'C' },
        ],
        relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
        views: [
          {
            id: 'default',
            name: 'Default',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'c', x: 100, y: 0 },
            ],
            viewEdges: [{ relationId: 'r1', source: 'a', target: 'c' }],
          },
        ],
      }),
    ).toThrow(/expects target element/);
  });

  it('rejects more than 100 properties on an element', () => {
    const properties: Record<string, string> = {};
    for (let i = 0; i < 101; i++) properties[`k${i}`] = 'v';
    expect(() =>
      parseArchProjectValue({
        name: 'x',
        elements: [{ id: 'a', type: 'NODE', name: 'A', properties }],
        relations: [],
        views: [
          { id: 'default', name: 'Default', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] },
        ],
      }),
    ).toThrow(/100/);
  });

  it('round-trips through stringifyArchProject + parseArchProject', () => {
    const project = parseArchProjectValue(minimalProject());
    const text = stringifyArchProject(project);
    const back = parseArchProject(text);
    expect(back.$schema).toBe(ARCHJSON_SCHEMA_URI);
    expect(back).toEqual({ ...project, $schema: ARCHJSON_SCHEMA_URI });
  });

  it('rejects a different $schema URI without rewriting it', () => {
    const raw = JSON.stringify({ ...minimalProject(), $schema: 'https://example.com/other.json' });
    expect(() => parseArchProject(raw)).toThrow(/\$schema/);
  });

  it('accepts viewEdge handles, manual waypoints, and routingMode', () => {
    const project = parseArchProjectValue({
      name: 'demo',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'DATA_OBJECT', name: 'B' },
      ],
      relations: [{ id: 'r1', type: 'ACCESS', source: 'a', target: 'b' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 200, y: 0 },
          ],
          viewEdges: [
            {
              relationId: 'r1',
              sourceHandle: 'e',
              targetHandle: 'w',
              routingMode: 'manual',
              routing: 'orthogonal',
              waypoints: [{ x: 100, y: -20 }],
              routeAnchors: { sx: 180, sy: 40, tx: 200, ty: 40 },
            },
          ],
        },
      ],
    });
    const ve = project.views[0]!.viewEdges[0]!;
    expect(ve.sourceHandle).toBe('e');
    expect(ve.targetHandle).toBe('w');
    expect(ve.routingMode).toBe('manual');
    expect(ve.waypoints).toEqual([{ x: 100, y: -20 }]);
  });

  it('findView returns named view when present, default when omitted, throws otherwise', () => {
    const project = parseArchProjectValue({
      name: 'x',
      elements: [{ id: 'a', type: 'NODE', name: 'A' }],
      relations: [],
      views: [
        { id: 'default', name: 'Default', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] },
        { id: 'alt', name: 'Alt', viewNodes: [{ elementId: 'a', x: 100, y: 100 }], viewEdges: [] },
      ],
    });
    expect(findView(project).id).toBe(DEFAULT_VIEW_ID);
    expect(findView(project, 'alt').id).toBe('alt');
    expect(() => findView(project, 'missing')).toThrow(/View not found/);
  });

  it('accepts viewEdge endpoints as element ids when viewNodes use local ids', () => {
    const project = parseArchProjectValue({
      name: 'x',
      elements: [
        { id: 'el-a', type: 'APPLICATION_SERVICE', name: 'Svc A' },
        { id: 'el-b', type: 'APPLICATION_SERVICE', name: 'Svc B' },
      ],
      relations: [{ id: 'rel1', type: 'FLOW', source: 'el-a', target: 'el-b' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { id: 'vn-a', elementId: 'el-a', x: 0, y: 0 },
            { id: 'vn-b', elementId: 'el-b', x: 100, y: 0 },
          ],
          viewEdges: [{ relationId: 'rel1', source: 'el-a', target: 'el-b' }],
        },
      ],
    });
    expect(project.views[0]!.viewEdges).toHaveLength(1);
  });

  it('exposes the documented type tables', () => {
    expect(Object.keys(ARCH_ELEMENT_SEMANTICS)).toContain('BUSINESS_ACTOR');
    expect(Object.keys(ARCH_ELEMENT_SEMANTICS)).toContain('APPLICATION_SERVICE');
    expect(Object.keys(ARCH_RELATION_TYPES)).toEqual(
      expect.arrayContaining([
        'SERVING',
        'FLOW',
        'TRIGGERING',
        'COMPOSITION',
        'AGGREGATION',
        'ASSIGNMENT',
        'REALIZATION',
        'ACCESS',
        'INFLUENCE',
        'ASSOCIATION',
      ]),
    );
  });

  it('every relation type maps to a defined flow', () => {
    for (const def of Object.values(ARCH_RELATION_TYPES)) {
      expect(['read', 'write', 'control', 'data', 'async', 'feedback']).toContain(def.flow);
    }
  });

  it('archProjectSchema enforces non-empty views array', () => {
    const r = archProjectSchema.safeParse({
      name: 'x',
      elements: [],
      relations: [],
      views: [],
    });
    expect(r.success).toBe(false);
  });
});

describe('loadArchProject', () => {
  it('loads the sample fixture', async () => {
    const raw = await readFile(sampleFixture, 'utf8');
    const project = loadArchProject(raw, 'sample');
    expect(project.views.length).toBeGreaterThanOrEqual(1);
  });

  it('loads a project value directly', () => {
    const project = loadArchProject(JSON.stringify(minimalProject()));
    expect(project.elements).toHaveLength(2);
  });

  it('allows viewEdges for relations introduced only in a time-layer add delta', () => {
    const project = parseArchProjectValue({
      name: 'demo',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'DATA_OBJECT', name: 'B' },
      ],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 200, y: 0 },
          ],
          viewEdges: [{ relationId: 'r_slice', routingMode: 'manual', waypoints: [{ x: 100, y: 10 }] }],
        },
      ],
      timeLayers: [
        {
          id: 't1',
          label: 'Slice',
          orderIndex: 1,
          elementDeltas: [],
          relationDeltas: [
            {
              op: 'add',
              relation: { id: 'r_slice', type: 'ACCESS', source: 'a', target: 'b' },
            },
          ],
        },
      ],
    });
    expect(project.views[0]!.viewEdges[0]!.relationId).toBe('r_slice');
  });

  it('allows viewEdges whose endpoints are only placed via time-layer viewPatches', () => {
    const project = parseArchProjectValue({
      name: 'demo',
      elements: [],
      relations: [],
      views: [
        {
          id: 'system-context',
          name: 'System context',
          viewNodes: [],
          viewEdges: [{ relationId: 'r_new', sourceHandle: 'e', targetHandle: 'w' }],
        },
      ],
      timeLayers: [
        {
          id: 't1',
          label: 'Slice',
          orderIndex: 1,
          elementDeltas: [
            { op: 'add', element: { id: 'el_src', type: 'APPLICATION_COMPONENT', name: 'Src' } },
            { op: 'add', element: { id: 'el_tgt', type: 'APPLICATION_COMPONENT', name: 'Tgt' } },
          ],
          relationDeltas: [
            {
              op: 'add',
              relation: { id: 'r_new', type: 'SERVING', source: 'el_src', target: 'el_tgt' },
            },
          ],
          viewPatches: {
            'system-context': {
              viewNodePatches: [
                { elementId: 'el_src', patch: { x: 10, y: 20 } },
                { elementId: 'el_tgt', patch: { x: 300, y: 20 } },
              ],
            },
          },
        },
      ],
    });
    expect(project.views[0]!.viewEdges[0]!.relationId).toBe('r_new');
  });

  it('rejects an invalid project', () => {
    expect(() => loadArchProject('{"version":7}')).toThrow(/Invalid arch project/);
  });

  it('accepts nested frame composites and collapsed flag', () => {
    const project = parseArchProjectValue({
      name: 'nested',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'APPLICATION_COMPONENT', name: 'B' },
      ],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'Default',
          compositeSymbols: [
            {
              id: 'outer',
              domainLabel: 'Outer',
              x: 0,
              y: 0,
              width: 400,
              height: 300,
              memberElementIds: ['a'],
              memberCompositeIds: ['inner'],
              layoutMode: 'frame',
            },
            {
              id: 'inner',
              domainLabel: 'Inner',
              x: 40,
              y: 40,
              width: 200,
              height: 120,
              memberElementIds: ['b'],
              layoutMode: 'frame',
              collapsed: true,
            },
          ],
          viewNodes: [
            { elementId: 'a', x: 20, y: 60 },
            { elementId: 'b', x: 80, y: 80 },
          ],
          viewEdges: [],
        },
      ],
    });
    expect(project.views[0]!.compositeSymbols).toHaveLength(2);
    expect(project.views[0]!.compositeSymbols![0]!.memberCompositeIds).toEqual(['inner']);
    expect(project.views[0]!.compositeSymbols![1]!.collapsed).toBe(true);
  });

  it('rejects composite with cyclic nested frames', () => {
    expect(() =>
      parseArchProjectValue({
        name: 'cycle',
        elements: [{ id: 'a', type: 'NODE', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'Default',
            compositeSymbols: [
              {
                id: 'f1',
                domainLabel: 'F1',
                x: 0,
                y: 0,
                width: 200,
                height: 200,
                memberElementIds: [],
                memberCompositeIds: ['f2'],
                layoutMode: 'frame',
              },
              {
                id: 'f2',
                domainLabel: 'F2',
                x: 20,
                y: 20,
                width: 120,
                height: 120,
                memberElementIds: ['a'],
                memberCompositeIds: ['f1'],
                layoutMode: 'frame',
              },
            ],
            viewNodes: [{ elementId: 'a', x: 40, y: 40 }],
            viewEdges: [],
          },
        ],
      }),
    ).toThrow(/cyclic nested-composite/);
  });

  it('rejects composite nested in two parent frames', () => {
    expect(() =>
      parseArchProjectValue({
        name: 'double',
        elements: [
          { id: 'a', type: 'NODE', name: 'A' },
          { id: 'b', type: 'NODE', name: 'B' },
          { id: 'c', type: 'NODE', name: 'C' },
        ],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'Default',
            compositeSymbols: [
              {
                id: 'p1',
                domainLabel: 'P1',
                x: 0,
                y: 0,
                width: 300,
                height: 300,
                memberElementIds: ['a'],
                memberCompositeIds: ['child'],
                layoutMode: 'frame',
              },
              {
                id: 'p2',
                domainLabel: 'P2',
                x: 400,
                y: 0,
                width: 300,
                height: 300,
                memberElementIds: ['b'],
                memberCompositeIds: ['child'],
                layoutMode: 'frame',
              },
              {
                id: 'child',
                domainLabel: 'Child',
                x: 40,
                y: 40,
                width: 120,
                height: 80,
                memberElementIds: ['c'],
                layoutMode: 'frame',
              },
            ],
            viewNodes: [
              { elementId: 'a', x: 20, y: 20 },
              { elementId: 'b', x: 420, y: 20 },
              { elementId: 'c', x: 60, y: 60 },
            ],
            viewEdges: [],
          },
        ],
      }),
    ).toThrow(/cannot appear in two parent frames/);
  });
});

// LW-NFR-TST-002: three fixtures — minimal valid, broken link, foreign form.
describe('LW-NFR-TST-002 fixtures', () => {
  const fixturesDir = join(repoRoot, 'tools/fixtures/arch-diagram');

  it('minimal.archjson passes validation', async () => {
    const raw = await readFile(join(fixturesDir, 'minimal.archjson'), 'utf8');
    const project = loadArchProject(raw);
    expect(project.elements).toHaveLength(1);
    expect(project.views).toHaveLength(1);
  });

  it('broken-link.archjson fails with a message naming the missing target', async () => {
    const raw = await readFile(join(fixturesDir, 'broken-link.archjson'), 'utf8');
    expect(() => loadArchProject(raw)).toThrow(/nonexistent/);
  });

  it('foreign-form.archjson is rejected as a non-archjson document', async () => {
    const raw = await readFile(join(fixturesDir, 'foreign-form.archjson'), 'utf8');
    expect(() => loadArchProject(raw)).toThrow(/Invalid arch project/);
  });
});
