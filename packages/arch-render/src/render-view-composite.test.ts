// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { ArchProject } from './schema/arch-project.js';
import {
  compositeDiagramId,
  groupFrameDiagramId,
  parseSyntheticCompositeDiagramId,
  resolveRenderModelForView,
} from './editor/render-view.js';

const minimalProject = (view: ArchProject['views'][0]): ArchProject => ({
  version: 2,
  name: 't',
  elements: [
    { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
    { id: 'b', type: 'APPLICATION_COMPONENT', name: 'B' },
  ],
  relations: [],
  views: [view],
});

describe('resolveRenderModelForView composites', () => {
  it('emits GROUPING under members for frame layoutMode', () => {
    const view = {
      id: 'default',
      name: 'Default',
      compositeSymbols: [
        {
          id: 'g1',
          domainLabel: 'My group',
          x: 0,
          y: 0,
          width: 400,
          height: 300,
          memberElementIds: ['a', 'b'],
          layoutMode: 'frame' as const,
        },
      ],
      viewNodes: [
        { elementId: 'a', x: 40, y: 50 },
        { elementId: 'b', x: 200, y: 80 },
      ],
      viewEdges: [],
    };
    const spec = resolveRenderModelForView(minimalProject(view), view);
    const gid = groupFrameDiagramId('default', 'g1');
    expect(spec.nodes[0]!.id).toBe(gid);
    expect(spec.nodes[0]!.type).toBe('GROUPING');
    expect(spec.nodes.map((n) => n.id)).toContain('a');
    expect(spec.nodes.map((n) => n.id)).toContain('b');
  });

  it('hides bundle members and maps edges to aggregate id', () => {
    const view = {
      id: 'default',
      name: 'Default',
      compositeSymbols: [
        {
          id: 'c1',
          domainLabel: 'Domain',
          x: 10,
          y: 10,
          width: 200,
          height: 120,
          memberElementIds: ['a', 'b'],
        },
      ],
      viewNodes: [
        { elementId: 'a', x: 40, y: 50 },
        { elementId: 'b', x: 200, y: 80 },
      ],
      viewEdges: [],
    };
    const spec = resolveRenderModelForView(minimalProject(view), view);
    const cid = compositeDiagramId('default', 'c1');
    expect(spec.nodes.some((n) => n.id === 'a' || n.id === 'b')).toBe(false);
    expect(spec.nodes.some((n) => n.id === cid && n.type === 'DOMAIN_AGGREGATE')).toBe(true);
  });

  it('hides timeLayerScopeId composites on Base resolve', () => {
    const view = {
      id: 'default',
      name: 'Default',
      compositeSymbols: [
        {
          id: 'gScoped',
          domainLabel: 'Q4 only',
          x: 0,
          y: 0,
          width: 400,
          height: 300,
          memberElementIds: ['a'],
          layoutMode: 'frame' as const,
          timeLayerScopeId: '2026-q4',
        },
      ],
      viewNodes: [{ elementId: 'a', x: 40, y: 50 }],
      viewEdges: [],
    };
    const specBase = resolveRenderModelForView(minimalProject(view), view, { activeTimeLayerId: 'base' });
    expect(specBase.nodes.some((n) => n.id === groupFrameDiagramId('default', 'gScoped'))).toBe(false);
    const specSlice = resolveRenderModelForView(minimalProject(view), view, { activeTimeLayerId: '2026-q4' });
    expect(specSlice.nodes.some((n) => n.id === groupFrameDiagramId('default', 'gScoped'))).toBe(true);
  });

  it('collapsed frame hides members and remaps external edges', () => {
    const view = {
      id: 'default',
      name: 'Default',
      compositeSymbols: [
        {
          id: 'g1',
          domainLabel: 'Collapsed group',
          x: 0,
          y: 0,
          width: 400,
          height: 300,
          memberElementIds: ['a', 'b'],
          layoutMode: 'frame' as const,
          collapsed: true,
        },
      ],
      viewNodes: [
        { elementId: 'a', x: 40, y: 50 },
        { elementId: 'b', x: 200, y: 80 },
      ],
      viewEdges: [{ relationId: 'r1' }],
    };
    const project: ArchProject = {
      version: 2,
      name: 't',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'APPLICATION_COMPONENT', name: 'B' },
        { id: 'c', type: 'APPLICATION_COMPONENT', name: 'C' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'c' }],
      views: [view],
    };
    const spec = resolveRenderModelForView(project, view);
    const gid = groupFrameDiagramId('default', 'g1');
    expect(spec.nodes.some((n) => n.id === 'a' || n.id === 'b')).toBe(false);
    expect(spec.nodes.some((n) => n.id === gid && n.collapsed === true)).toBe(true);
    expect(spec.edges[0]!.source).toBe(gid);
    expect(spec.edges[0]!.target).toBe('c');
  });

  it('draws outer frame before inner frame (nesting depth order)', () => {
    const view = {
      id: 'default',
      name: 'Default',
      compositeSymbols: [
        {
          id: 'outer',
          domainLabel: 'Outer',
          x: 0,
          y: 0,
          width: 500,
          height: 400,
          memberElementIds: ['a'],
          memberCompositeIds: ['inner'],
          layoutMode: 'frame' as const,
        },
        {
          id: 'inner',
          domainLabel: 'Inner',
          x: 40,
          y: 40,
          width: 200,
          height: 150,
          memberElementIds: ['b'],
          layoutMode: 'frame' as const,
        },
      ],
      viewNodes: [
        { elementId: 'a', x: 20, y: 60 },
        { elementId: 'b', x: 80, y: 80 },
      ],
      viewEdges: [],
    };
    const spec = resolveRenderModelForView(minimalProject(view), view);
    const outerId = groupFrameDiagramId('default', 'outer');
    const innerId = groupFrameDiagramId('default', 'inner');
    const outerIdx = spec.nodes.findIndex((n) => n.id === outerId);
    const innerIdx = spec.nodes.findIndex((n) => n.id === innerId);
    expect(outerIdx).toBeGreaterThanOrEqual(0);
    expect(innerIdx).toBeGreaterThan(outerIdx);
  });
});

describe('parseSyntheticCompositeDiagramId', () => {
  it('parseSyntheticCompositeDiagramId round-trips frame and bundle ids', () => {
    expect(parseSyntheticCompositeDiagramId('groupframe:v1:g1')).toEqual({
      mode: 'frame',
      viewId: 'v1',
      compositeId: 'g1',
    });
    expect(parseSyntheticCompositeDiagramId('composite:default:c1')).toEqual({
      mode: 'bundle',
      viewId: 'default',
      compositeId: 'c1',
    });
    expect(parseSyntheticCompositeDiagramId('nope')).toBeNull();
  });
});
