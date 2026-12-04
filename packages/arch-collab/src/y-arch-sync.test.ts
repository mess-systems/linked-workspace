// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { ArchProject } from '@linked-workspace/arch-core';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import { emptyRenderView, revalidateSpec } from '@linked-workspace/arch-core';
import { addNode, addEdge } from '@linked-workspace/arch-render';
import { groupFrameDiagramId, parseSyntheticCompositeDiagramId } from '@linked-workspace/arch-render';
import {
  applyFrameCompositeMoveInTimeLayer,
  archProjectFromYDoc,
  clearActiveView,
  createFrameCompositeFromSelection,
  createView,
  deleteView,
  renderViewFromYDoc,
  ensureDocShape,
  getActiveViewId,
  getProjectName,
  getViewEdgeRouting,
  listViews,
  setViewEdgeRouting,
  renameView,
  replaceDiagramInYDoc,
  replaceProjectInYDoc,
  createTimeLayerInYDoc,
  getActiveTimeLayerId,
  setActiveTimeLayerId,
  setActiveViewId,
  setProjectName,
  subscribeDiagram,
  subscribeProjectName,
  subscribeViews,
  yBatchPatchNodePositions,
  yDeleteViewEdge,
  yDeleteViewNode,
  yWriteEdge,
  yWriteNode,
  yWriteViewNode,
  yWriteElement,
  yPatchViewEdgeRoute,
  yPatchRelation,
  patchRelationAddInTimeLayer,
  upsertViewNodePatchInTimeLayer,
  appendRelationAddInTimeLayer,
  appendElementAddInTimeLayer,
  removeSliceOnlyRelationFromTimeLayer,
  isSliceOnlyRelation,
  setCompositeCollapsed,
  deleteViewCompositeSymbol,
  mergeCompositesFromArchProject,
} from './y-arch-sync.js';

describe('y-arch-sync', () => {
  it('round-trips empty diagram', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceDiagramInYDoc(ydoc, emptyRenderView());
    const spec = renderViewFromYDoc(ydoc);
    expect(spec.nodes).toHaveLength(0);
    expect(spec.edges).toHaveLength(0);
  });

  it('round-trips nodes and edges with validation', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_SERVICE', 100, 100);
    spec = addNode(spec, 'SYSTEM_SOFTWARE', 300, 100);
    const a = spec.nodes[0]!.id;
    const b = spec.nodes[1]!.id;
    spec = revalidateSpec(addEdge(spec, a, b, 'HTTPS'));
    replaceDiagramInYDoc(ydoc, spec);
    const out = renderViewFromYDoc(ydoc);
    expect(out.nodes).toHaveLength(2);
    expect(out.edges).toHaveLength(1);
    expect(out.edges[0]!.source).toBe(a);
    expect(out.edges[0]!.target).toBe(b);
  });

  it('incremental node position patches merge', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_COMPONENT', 10, 20);
    const id = spec.nodes[0]!.id;
    replaceDiagramInYDoc(ydoc, spec);
    yBatchPatchNodePositions(ydoc, [{ id, x: 99, y: 88 }]);
    const out = renderViewFromYDoc(ydoc);
    expect(out.nodes[0]!.x).toBe(99);
    expect(out.nodes[0]!.y).toBe(88);
  });

  it('persists frame composite and moves members when the frame moves', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_SERVICE', 100, 100);
    spec = addNode(spec, 'SYSTEM_SOFTWARE', 300, 100);
    spec = revalidateSpec(spec);
    replaceDiagramInYDoc(ydoc, spec);
    const project = archProjectFromYDoc(ydoc);
    const a = project.elements[0]!.id;
    const b = project.elements[1]!.id;
    const ax0 = project.views[0]!.viewNodes.find((v) => v.elementId === a)!.x;
    createFrameCompositeFromSelection(ydoc, 'default', [a, b], { label: 'G' });
    const p2 = archProjectFromYDoc(ydoc);
    const cs = p2.views[0]!.compositeSymbols![0]!;
    expect(cs.layoutMode).toBe('frame');
    const gid = groupFrameDiagramId('default', cs.id);
    yBatchPatchNodePositions(ydoc, [{ id: gid, x: cs.x + 10, y: cs.y + 5 }]);
    const p3 = archProjectFromYDoc(ydoc);
    const cs3 = p3.views[0]!.compositeSymbols![0]!;
    expect(cs3.x).toBe(cs.x + 10);
    const ax1 = p3.views[0]!.viewNodes.find((v) => v.elementId === a)!.x;
    expect(ax1).toBe(ax0 + 10);
  });

  it('frame move on time slice updates patches only (Base viewNodes unchanged)', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project = parseArchProjectValue({
      name: 'p',
      elements: [
        { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
        { id: 'b', type: 'SYSTEM_SOFTWARE', name: 'B' },
      ],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'D',
          viewNodes: [
            { elementId: 'a', x: 100, y: 100 },
            { elementId: 'b', x: 300, y: 100 },
          ],
          viewEdges: [],
        },
      ],
      timeLayers: [
        {
          id: 'L1',
          label: 'Slice',
          orderIndex: 1,
          elementDeltas: [],
          relationDeltas: [],
          viewPatches: {
            default: {
              viewNodePatches: [
                { elementId: 'a', patch: { x: 110, y: 105 } },
                { elementId: 'b', patch: { x: 310, y: 105 } },
              ],
            },
          },
        },
      ],
    });
    replaceProjectInYDoc(ydoc, project);
    const axBase0 = archProjectFromYDoc(ydoc).views[0]!.viewNodes.find((v) => v.elementId === 'a')!.x;
    createFrameCompositeFromSelection(ydoc, 'default', ['a', 'b'], {
      label: 'G',
      timeLayerScopeId: 'L1',
      frameRect: { x: 90, y: 80, width: 240, height: 80 },
    });
    const p2 = archProjectFromYDoc(ydoc);
    const cs = p2.views[0]!.compositeSymbols![0]!;
    const gid = groupFrameDiagramId('default', cs.id);
    const parsed = parseSyntheticCompositeDiagramId(gid);
    expect(parsed?.mode).toBe('frame');
    applyFrameCompositeMoveInTimeLayer(ydoc, 'default', 'L1', parsed!, cs.x + 10, cs.y + 7);
    const p3 = archProjectFromYDoc(ydoc);
    const axBase1 = p3.views[0]!.viewNodes.find((v) => v.elementId === 'a')!.x;
    expect(axBase1).toBe(axBase0);
    const layer = p3.timeLayers!.find((l) => l.id === 'L1')!;
    const pa = layer.viewPatches!.default!.viewNodePatches!.find((p) => p.elementId === 'a')!;
    expect(pa.patch.x).toBe(120);
    expect(pa.patch.y).toBe(112);
  });

  it('groups slice-only elements on a time layer without baseline viewNodes', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project = parseArchProjectValue({
      name: 'p',
      elements: [{ id: 'a', type: 'APPLICATION_SERVICE', name: 'A' }],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'D',
          viewNodes: [{ elementId: 'a', x: 100, y: 100 }],
          viewEdges: [],
        },
      ],
      timeLayers: [
        {
          id: 'L1',
          label: 'Slice',
          orderIndex: 1,
          elementDeltas: [
            { op: 'add', element: { id: 'el_slice', type: 'SYSTEM_SOFTWARE', name: 'Slice DB' } },
          ],
          relationDeltas: [],
          viewPatches: {
            default: {
              viewNodePatches: [{ elementId: 'el_slice', patch: { x: 300, y: 120 } }],
            },
          },
        },
      ],
    });
    replaceProjectInYDoc(ydoc, project);
    expect(() =>
      createFrameCompositeFromSelection(ydoc, 'default', ['el_slice'], {
        label: 'Slice group',
        timeLayerScopeId: 'L1',
        frameRect: { x: 276, y: 96, width: 168, height: 128 },
      }),
    ).not.toThrow();
    const p = archProjectFromYDoc(ydoc);
    expect(p.views[0]!.compositeSymbols![0]!.memberElementIds).toEqual(['el_slice']);
  });

  it('creates nested frame from frames and elements', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_SERVICE', 100, 100);
    spec = addNode(spec, 'SYSTEM_SOFTWARE', 300, 100);
    spec = revalidateSpec(spec);
    replaceDiagramInYDoc(ydoc, spec);
    const project = archProjectFromYDoc(ydoc);
    const a = project.elements[0]!.id;
    const b = project.elements[1]!.id;
    createFrameCompositeFromSelection(ydoc, 'default', [b], { label: 'Inner' });
    const innerId = archProjectFromYDoc(ydoc).views[0]!.compositeSymbols![0]!.id;
    createFrameCompositeFromSelection(ydoc, 'default', [a], {
      label: 'Outer',
      memberCompositeIds: [innerId],
    });
    const p = archProjectFromYDoc(ydoc);
    const outer = p.views[0]!.compositeSymbols!.find((c) => c.domainLabel === 'Outer')!;
    expect(outer.memberCompositeIds).toEqual([innerId]);
    expect(outer.memberElementIds).toEqual([a]);
  });

  it('re-parents an existing frame when nesting into a new outer group', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_SERVICE', 50, 50);
    spec = addNode(spec, 'SYSTEM_SOFTWARE', 200, 50);
    spec = addNode(spec, 'APPLICATION_COMPONENT', 400, 50);
    spec = revalidateSpec(spec);
    replaceDiagramInYDoc(ydoc, spec);
    const p0 = archProjectFromYDoc(ydoc);
    const [a, b, c] = p0.elements.map((e) => e.id);
    createFrameCompositeFromSelection(ydoc, 'default', [a, b], {
      label: 'Inner',
      frameRect: { x: 26, y: 26, width: 220, height: 128 },
    });
    const innerId = archProjectFromYDoc(ydoc).views[0]!.compositeSymbols![0]!.id;
    createFrameCompositeFromSelection(ydoc, 'default', [c], {
      label: 'Outer',
      memberCompositeIds: [innerId],
      frameRect: { x: 0, y: 0, width: 500, height: 200 },
    });
    const p = archProjectFromYDoc(ydoc);
    expect(p.views[0]!.compositeSymbols).toHaveLength(2);
    const outer = p.views[0]!.compositeSymbols!.find((x) => x.domainLabel === 'Outer')!;
    expect(outer.memberCompositeIds).toEqual([innerId]);
    expect(outer.memberElementIds).toEqual([c]);
  });

  it('mergeCompositesFromArchProject restores composites missing from Yjs', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_SERVICE', 40, 40);
    spec = revalidateSpec(spec);
    replaceDiagramInYDoc(ydoc, spec);
    const elId = archProjectFromYDoc(ydoc).elements[0]!.id;
    const disk = parseArchProjectValue({
      name: 'p',
      elements: [{ id: elId, type: 'APPLICATION_SERVICE', name: 'A' }],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'D',
          compositeSymbols: [
            {
              id: 'g1',
              domainLabel: 'Saved group',
              x: 0,
              y: 0,
              width: 200,
              height: 120,
              memberElementIds: [elId],
              layoutMode: 'frame',
            },
          ],
          viewNodes: [{ elementId: elId, x: 40, y: 40 }],
          viewEdges: [],
        },
      ],
    });
    mergeCompositesFromArchProject(ydoc, disk);
    const p = archProjectFromYDoc(ydoc);
    expect(p.views[0]!.compositeSymbols?.[0]?.id).toBe('g1');
  });

  it('collapse and expand preserve member viewNode positions', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_SERVICE', 100, 100);
    spec = addNode(spec, 'SYSTEM_SOFTWARE', 300, 100);
    spec = revalidateSpec(spec);
    replaceDiagramInYDoc(ydoc, spec);
    const project = archProjectFromYDoc(ydoc);
    const a = project.elements[0]!.id;
    const b = project.elements[1]!.id;
    createFrameCompositeFromSelection(ydoc, 'default', [a, b], { label: 'G' });
    const csId = archProjectFromYDoc(ydoc).views[0]!.compositeSymbols![0]!.id;
    const ax0 = archProjectFromYDoc(ydoc).views[0]!.viewNodes.find((v) => v.elementId === a)!.x;
    setCompositeCollapsed(ydoc, 'default', csId, true);
    const view = archProjectFromYDoc(ydoc).views[0]!;
    expect(view.compositeSymbols![0]!.collapsed).toBe(true);
    expect(view.viewNodes.find((v) => v.elementId === a)!.x).toBe(ax0);
    setCompositeCollapsed(ydoc, 'default', csId, false);
    expect(archProjectFromYDoc(ydoc).views[0]!.compositeSymbols![0]!.collapsed).toBe(false);
  });

  it('delete parent frame detaches nested frames without moving them', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    let spec = emptyRenderView();
    spec = addNode(spec, 'APPLICATION_SERVICE', 100, 100);
    spec = revalidateSpec(spec);
    replaceDiagramInYDoc(ydoc, spec);
    const a = archProjectFromYDoc(ydoc).elements[0]!.id;
    createFrameCompositeFromSelection(ydoc, 'default', [a], { label: 'Inner' });
    const innerId = archProjectFromYDoc(ydoc).views[0]!.compositeSymbols![0]!.id;
    createFrameCompositeFromSelection(ydoc, 'default', [], {
      label: 'Outer',
      memberCompositeIds: [innerId],
    });
    const outerId = archProjectFromYDoc(ydoc).views[0]!.compositeSymbols!.find((c) => c.domainLabel === 'Outer')!.id;
    const innerX = archProjectFromYDoc(ydoc).views[0]!.compositeSymbols!.find((c) => c.id === innerId)!.x;
    deleteViewCompositeSymbol(ydoc, 'default', outerId);
    const after = archProjectFromYDoc(ydoc).views[0]!.compositeSymbols!.find((c) => c.id === innerId)!;
    expect(after.x).toBe(innerX);
    expect(after.memberCompositeIds ?? []).toEqual([]);
  });

  it('view CRUD round-trip: create -> rename -> delete', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const id = createView(ydoc, 'Data Flow');
    expect(id).toBe('data-flow');
    expect(listViews(ydoc).map((v) => v.id)).toContain('data-flow');
    expect(listViews(ydoc).find((v) => v.id === 'data-flow')!.name).toBe('Data Flow');

    renameView(ydoc, 'data-flow', 'Data Flow renamed');
    expect(listViews(ydoc).find((v) => v.id === 'data-flow')!.name).toBe('Data Flow renamed');

    setActiveViewId(ydoc, 'data-flow');
    expect(getActiveViewId(ydoc)).toBe('data-flow');

    deleteView(ydoc, 'data-flow');
    expect(listViews(ydoc).find((v) => v.id === 'data-flow')).toBeUndefined();
    expect(getActiveViewId(ydoc)).not.toBe('data-flow');
  });

  it('createView dedupes ids when names slugify to the same string', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const a = createView(ydoc, 'View');
    const b = createView(ydoc, 'view');
    const c = createView(ydoc, 'VIEW!');
    expect(new Set([a, b, c]).size).toBe(3);
    expect([a, b, c]).toEqual(['view', 'view-2', 'view-3']);
  });

  it('createView falls back to "view" for empty-after-slug names', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    expect(() => createView(ydoc, '   ')).toThrow(/cannot be empty/);
    const id = createView(ydoc, '!!!');
    expect(id).toBe('view');
  });

  it('setActiveViewId rejects unknown ids', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    createView(ydoc, 'A');
    expect(() => setActiveViewId(ydoc, 'nope')).toThrow(/View not found: nope/);
  });

  it('deleteView refuses to remove the last remaining view', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const id = createView(ydoc, 'Only');
    // The doc now has 'default' (created by upgradeWireToV2) plus 'only'.
    deleteView(ydoc, 'default');
    expect(listViews(ydoc).map((v) => v.id)).toEqual([id]);
    expect(() => deleteView(ydoc, id)).toThrow(/last remaining view/);
  });

  it('deleting the active view rebases to the first remaining view', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    createView(ydoc, 'B');
    createView(ydoc, 'C');
    setActiveViewId(ydoc, 'b');
    deleteView(ydoc, 'b');
    expect(getActiveViewId(ydoc)).not.toBe('b');
    expect(listViews(ydoc).map((v) => v.id)).toContain(getActiveViewId(ydoc));
  });

  it('replaceProjectInYDoc preserves all views, elements, and relations', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project: ArchProject = {
      name: 'demo-project',
      elements: [
        { id: 'a', type: 'BUSINESS_ACTOR', name: 'Actor A', tags: ['top'] },
        { id: 'b', type: 'APPLICATION_COMPONENT', name: 'App B', description: 'hello' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
      views: [
        {
          id: 'system-context',
          name: 'System Context',
          viewNodes: [
            { elementId: 'a', x: 10, y: 10 },
            { elementId: 'b', x: 200, y: 10 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
        {
          id: 'data-flow',
          name: 'Data Flow',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 100, y: 100 },
          ],
          viewEdges: [{ relationId: 'r1', flow: 'data' }],
        },
      ],
    };
    replaceProjectInYDoc(ydoc, project);
    expect(getActiveViewId(ydoc)).toBe('system-context');
    expect(getProjectName(ydoc)).toBe('demo-project');
    const out = archProjectFromYDoc(ydoc);
    expect(out.elements.map((e) => e.id).sort()).toEqual(['a', 'b']);
    expect(out.relations.map((r) => r.id)).toEqual(['r1']);
    expect(new Set(out.views.map((v) => v.id))).toEqual(
      new Set(['system-context', 'data-flow']),
    );
    const dataFlow = out.views.find((v) => v.id === 'data-flow')!;
    expect(dataFlow.viewEdges[0]!.flow).toBe('data');
    const elB = out.elements.find((e) => e.id === 'b')!;
    expect(elB.description).toBe('hello');
  });

  it('subscribeViews fires once immediately and on view CRUD', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const calls: { count: number; lastIds: string[]; lastActive: string } = {
      count: 0,
      lastIds: [],
      lastActive: '',
    };
    const unsub = subscribeViews(ydoc, (views, activeId) => {
      calls.count += 1;
      calls.lastIds = views.map((v) => v.id);
      calls.lastActive = activeId;
    });
    expect(calls.count).toBe(1);
    createView(ydoc, 'New');
    expect(calls.lastIds).toContain('new');
    expect(calls.count).toBeGreaterThanOrEqual(2);
    unsub();
  });

  it('setProjectName + subscribeProjectName round-trip', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const seen: string[] = [];
    const unsub = subscribeProjectName(ydoc, (n) => seen.push(n));
    expect(seen.length).toBe(1);
    setProjectName(ydoc, 'My Diagram');
    expect(getProjectName(ydoc)).toBe('My Diagram');
    expect(seen[seen.length - 1]).toBe('My Diagram');
    unsub();
  });

  it('yWriteViewNode places one element into multiple views without duplicating elementsMap', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project: ArchProject = {
      name: 'reuse',
      elements: [{ id: 'shared', type: 'ARTIFACT', name: 'Shared' }],
      relations: [],
      views: [
        { id: 'default', name: 'Default View', viewNodes: [], viewEdges: [] },
        { id: 'asdf', name: 'asdf', viewNodes: [], viewEdges: [] },
        { id: 'asdf-2', name: 'asdf', viewNodes: [], viewEdges: [] },
      ],
    };
    replaceProjectInYDoc(ydoc, project);
    yWriteViewNode(ydoc, { elementId: 'shared', x: 10, y: 20 }, 'default');
    yWriteViewNode(ydoc, { elementId: 'shared', x: 30, y: 40 }, 'asdf');
    yWriteViewNode(ydoc, { elementId: 'shared', x: 50, y: 60 }, 'asdf-2');
    const out = archProjectFromYDoc(ydoc);
    expect(out.elements).toHaveLength(1);
    for (const viewId of ['default', 'asdf', 'asdf-2']) {
      const vn = out.views.find((v) => v.id === viewId)!.viewNodes;
      expect(vn).toHaveLength(1);
      expect(vn[0]!.elementId).toBe('shared');
    }
  });

  it('yDeleteViewNode removes the viewNode from the target view only and leaves the element + other views intact', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project: ArchProject = {
      name: 'p',
      elements: [{ id: 'shared', type: 'ARTIFACT', name: 'Shared' }],
      relations: [],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [{ elementId: 'shared', x: 0, y: 0 }],
          viewEdges: [],
        },
        {
          id: 'other',
          name: 'Other',
          viewNodes: [{ elementId: 'shared', x: 99, y: 99 }],
          viewEdges: [],
        },
      ],
    };
    replaceProjectInYDoc(ydoc, project);
    yDeleteViewNode(ydoc, 'shared', 'default');
    const out = archProjectFromYDoc(ydoc);
    expect(out.elements.find((e) => e.id === 'shared')).toBeDefined();
    expect(out.views.find((v) => v.id === 'default')!.viewNodes).toHaveLength(0);
    expect(out.views.find((v) => v.id === 'other')!.viewNodes).toHaveLength(1);
  });

  it('yDeleteViewNode also drops view-edges in the same view that touch the element', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project: ArchProject = {
      name: 'p',
      elements: [
        { id: 'a', type: 'ARTIFACT', name: 'A' },
        { id: 'b', type: 'ARTIFACT', name: 'B' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 100, y: 0 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
        {
          id: 'other',
          name: 'Other',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 100, y: 0 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
      ],
    };
    replaceProjectInYDoc(ydoc, project);
    yDeleteViewNode(ydoc, 'a', 'default');
    const out = archProjectFromYDoc(ydoc);
    expect(out.relations.map((r) => r.id)).toEqual(['r1']);
    const def = out.views.find((v) => v.id === 'default')!;
    expect(def.viewNodes.map((vn) => vn.elementId)).toEqual(['b']);
    expect(def.viewEdges).toHaveLength(0);
    const other = out.views.find((v) => v.id === 'other')!;
    expect(other.viewNodes).toHaveLength(2);
    expect(other.viewEdges).toHaveLength(1);
  });

  it('yDeleteViewEdge removes the viewEdge from the target view only and leaves the relation + other views intact', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project: ArchProject = {
      name: 'p',
      elements: [
        { id: 'a', type: 'ARTIFACT', name: 'A' },
        { id: 'b', type: 'ARTIFACT', name: 'B' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 100, y: 0 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
        {
          id: 'other',
          name: 'Other',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 100, y: 0 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
      ],
    };
    replaceProjectInYDoc(ydoc, project);
    yDeleteViewEdge(ydoc, 'r1', 'default');
    const out = archProjectFromYDoc(ydoc);
    expect(out.relations.map((r) => r.id)).toEqual(['r1']);
    expect(out.views.find((v) => v.id === 'default')!.viewEdges).toHaveLength(0);
    expect(out.views.find((v) => v.id === 'other')!.viewEdges).toHaveLength(1);
  });

  it('clearActiveView removes all viewNodes and viewEdges from the target view but leaves elements/relations and other views intact', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project: ArchProject = {
      name: 'p',
      elements: [
        { id: 'a', type: 'ARTIFACT', name: 'A' },
        { id: 'b', type: 'ARTIFACT', name: 'B' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 100, y: 0 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
        {
          id: 'other',
          name: 'Other',
          viewNodes: [{ elementId: 'a', x: 0, y: 0 }],
          viewEdges: [],
        },
      ],
    };
    replaceProjectInYDoc(ydoc, project);
    clearActiveView(ydoc, 'default');
    const out = archProjectFromYDoc(ydoc);
    expect(out.elements).toHaveLength(2);
    expect(out.relations).toHaveLength(1);
    const def = out.views.find((v) => v.id === 'default')!;
    expect(def.viewNodes).toHaveLength(0);
    expect(def.viewEdges).toHaveLength(0);
    expect(out.views.find((v) => v.id === 'other')!.viewNodes).toHaveLength(1);
  });

  it('subscribeDiagram emits updates', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceDiagramInYDoc(ydoc, emptyRenderView());
    let count = 0;
    const unsub = subscribeDiagram(ydoc, () => {
      count++;
    });
    expect(count).toBeGreaterThanOrEqual(1);
    yWriteNode(ydoc, {
      id: 'n1',
      type: 'APPLICATION_COMPONENT',
      title: 'C',
      subtitle: '',
      x: 0,
      y: 0,
    });
    expect(count).toBeGreaterThanOrEqual(2);
    unsub();
    yWriteEdge(ydoc, {
      id: 'e1',
      source: 'n1',
      target: 'n1',
      label: 'loop',
    });
    expect(renderViewFromYDoc(ydoc).edges).toHaveLength(1);
  });

  it('persists timeLayers on shared wire and resolves diagram with active slice', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project = parseArchProjectValue({
      name: 'p',
      elements: [{ id: 'a', type: 'APPLICATION_SERVICE', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
      timeLayers: [
        {
          id: 'L1',
          label: 'Slice',
          orderIndex: 1,
          elementDeltas: [{ op: 'patch', id: 'a', patch: { name: 'Renamed' } }],
          relationDeltas: [],
        },
      ],
    });
    replaceProjectInYDoc(ydoc, project);
    const round = archProjectFromYDoc(ydoc);
    expect(round.timeLayers).toHaveLength(1);
    expect(round.timeLayers![0]!.elementDeltas[0]).toMatchObject({
      op: 'patch',
      id: 'a',
      patch: { name: 'Renamed' },
    });
    setActiveTimeLayerId(ydoc, 'L1');
    const spec = renderViewFromYDoc(ydoc);
    expect(spec.nodes.find((n) => n.archElementId === 'a' || n.id === 'a')?.title).toBe('Renamed');
  });

  it('createTimeLayerInYDoc activates the new layer', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project = parseArchProjectValue({
      name: 'p',
      elements: [{ id: 'a', type: 'APPLICATION_SERVICE', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
      timeLayers: [],
    });
    replaceProjectInYDoc(ydoc, project);
    expect(getActiveTimeLayerId(ydoc)).toBe('base');
    createTimeLayerInYDoc(ydoc, 'Lnew', 'New slice');
    expect(getActiveTimeLayerId(ydoc)).toBe('Lnew');
  });

  it('createTimeLayerInYDoc rejects reserved id and duplicates', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project = parseArchProjectValue({
      name: 'p',
      elements: [{ id: 'a', type: 'APPLICATION_SERVICE', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
      timeLayers: [
        {
          id: 'dup',
          label: 'Dup',
          orderIndex: 1,
          elementDeltas: [],
          relationDeltas: [],
        },
      ],
    });
    replaceProjectInYDoc(ydoc, project);
    expect(() => createTimeLayerInYDoc(ydoc, 'base', 'Base')).toThrow(/reserved/);
    expect(() => createTimeLayerInYDoc(ydoc, 'dup', 'Again')).toThrow(/already exists/);
  });

  it('round-trips per-view edgeRouting and resolves it onto spec edges', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    const project = parseArchProjectValue({
      name: 'p',
      elements: [
        { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
        { id: 'b', type: 'APPLICATION_SERVICE', name: 'B' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
      views: [
        {
          id: 'default',
          name: 'D',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 300, y: 0 },
          ],
          viewEdges: [{ relationId: 'r1' }],
        },
      ],
    });
    replaceProjectInYDoc(ydoc, project);

    expect(getViewEdgeRouting(ydoc, 'default')).toBe('curved');
    expect(renderViewFromYDoc(ydoc).edges[0]?.routing).toBeUndefined();

    setViewEdgeRouting(ydoc, 'default', 'orthogonal');
    expect(getViewEdgeRouting(ydoc, 'default')).toBe('orthogonal');
    expect(archProjectFromYDoc(ydoc).views[0]?.edgeRouting).toBe('orthogonal');
    expect(renderViewFromYDoc(ydoc).edges[0]?.routing).toBe('orthogonal');

    // Full project round-trip keeps the setting.
    replaceProjectInYDoc(ydoc, archProjectFromYDoc(ydoc));
    expect(getViewEdgeRouting(ydoc, 'default')).toBe('orthogonal');

    setViewEdgeRouting(ydoc, 'default', 'curved');
    expect(archProjectFromYDoc(ydoc).views[0]?.edgeRouting).toBeUndefined();
  });

  it('round-trips sourceHandle, waypoints, and routingMode on a viewEdge', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 'p',
        elements: [
          { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
          { id: 'b', type: 'APPLICATION_SERVICE', name: 'B' },
        ],
        relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b' }],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 300, y: 0 },
            ],
            viewEdges: [{ relationId: 'r1', sourceHandle: 'e', targetHandle: 'w' }],
          },
        ],
      }),
    );
    yPatchViewEdgeRoute(ydoc, 'r1', {
      routingMode: 'manual',
      waypoints: [{ x: 140, y: -12 }],
      routeAnchors: { sx: 180, sy: 40, tx: 300, ty: 40 },
    });
    const ve = archProjectFromYDoc(ydoc).views[0]!.viewEdges[0]!;
    expect(ve.sourceHandle).toBe('e');
    expect(ve.targetHandle).toBe('w');
    expect(ve.routingMode).toBe('manual');
    expect(ve.waypoints).toEqual([{ x: 140, y: -12 }]);
    expect(renderViewFromYDoc(ydoc).edges[0]?.waypoints).toEqual([{ x: 140, y: -12 }]);

    yPatchViewEdgeRoute(ydoc, 'r1', {
      routingMode: null,
      waypoints: null,
      routeAnchors: null,
    });
    const cleared = archProjectFromYDoc(ydoc).views[0]!.viewEdges[0]!;
    expect(cleared.routingMode).toBeUndefined();
    expect(cleared.waypoints).toBeUndefined();
  });

  it('yPatchRelation updates baseline relation type, label, and properties', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 't',
        elements: [
          { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
          { id: 'b', type: 'APPLICATION_SERVICE', name: 'B' },
        ],
        relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b', label: 'old' }],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 300, y: 0 },
            ],
            viewEdges: [{ relationId: 'r1' }],
          },
        ],
      }),
    );
    yPatchRelation(ydoc, 'r1', {
      type: 'FLOW',
      label: 'HTTPS',
      properties: { proto: 'tls' },
    });
    const rel = archProjectFromYDoc(ydoc).relations.find((r) => r.id === 'r1')!;
    expect(rel.type).toBe('FLOW');
    expect(rel.label).toBe('HTTPS');
    expect(rel.properties).toEqual({ proto: 'tls' });

    yPatchRelation(ydoc, 'r1', { label: null, properties: null });
    const cleared = archProjectFromYDoc(ydoc).relations.find((r) => r.id === 'r1')!;
    expect(cleared.label).toBeUndefined();
    expect(cleared.properties).toBeUndefined();
    expect(cleared.type).toBe('FLOW');
  });

  it('patchRelationAddInTimeLayer rewrites a slice-only relation add delta', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 't',
        elements: [
          { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
          { id: 'b', type: 'APPLICATION_SERVICE', name: 'B' },
        ],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 300, y: 0 },
            ],
            viewEdges: [],
          },
        ],
      }),
    );
    createTimeLayerInYDoc(ydoc, 't1', 'Slice');
    setActiveTimeLayerId(ydoc, 't1');
    appendRelationAddInTimeLayer(ydoc, 't1', {
      id: 'r_new',
      type: 'SERVING',
      source: 'a',
      target: 'b',
      label: 'old',
    });
    expect(isSliceOnlyRelation(ydoc, 't1', 'r_new')).toBe(true);
    patchRelationAddInTimeLayer(ydoc, 't1', 'r_new', {
      type: 'FLOW',
      label: 'new',
      properties: { k: 'v' },
    });
    const layer = archProjectFromYDoc(ydoc).timeLayers!.find((l) => l.id === 't1')!;
    const add = layer.relationDeltas.find((d) => d.op === 'add' && d.relation.id === 'r_new');
    expect(add?.op).toBe('add');
    if (add?.op === 'add') {
      expect(add.relation.type).toBe('FLOW');
      expect(add.relation.label).toBe('new');
      expect(add.relation.properties).toEqual({ k: 'v' });
    }
    expect(() => patchRelationAddInTimeLayer(ydoc, 't1', 'missing', { label: 'x' })).toThrow(
      /Only relations created/,
    );
  });

  it('allows viewEdge route patches for slice-only relations and cleans them on remove', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 't',
        elements: [
          { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
          { id: 'b', type: 'APPLICATION_SERVICE', name: 'B' },
        ],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 300, y: 0 },
            ],
            viewEdges: [],
          },
        ],
      }),
    );
    createTimeLayerInYDoc(ydoc, 't1', 'Slice');
    setActiveTimeLayerId(ydoc, 't1');
    appendRelationAddInTimeLayer(ydoc, 't1', {
      id: 'r_slice',
      type: 'SERVING',
      source: 'a',
      target: 'b',
    });
    yPatchViewEdgeRoute(ydoc, 'r_slice', {
      routingMode: 'manual',
      waypoints: [{ x: 140, y: -20 }],
      sourceHandle: 'e',
      targetHandle: 'w',
    });
    // Must parse even though relation lives only in the time layer.
    const project = archProjectFromYDoc(ydoc);
    expect(project.views[0]!.viewEdges.find((ve) => ve.relationId === 'r_slice')?.routingMode).toBe(
      'manual',
    );

    removeSliceOnlyRelationFromTimeLayer(ydoc, 't1', 'r_slice');
    const after = archProjectFromYDoc(ydoc);
    expect(after.views[0]!.viewEdges.some((ve) => ve.relationId === 'r_slice')).toBe(false);
    expect(isSliceOnlyRelation(ydoc, 't1', 'r_slice')).toBe(false);
  });

  it('self-heals viewEdges whose endpoints reference removed slice nodes', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 't',
        elements: [],
        relations: [],
        views: [
          {
            id: 'system-context',
            name: 'System context',
            viewNodes: [],
            viewEdges: [],
          },
        ],
      }),
    );
    createTimeLayerInYDoc(ydoc, 't1', 'Slice');
    appendElementAddInTimeLayer(
      ydoc,
      't1',
      { id: 'el_src', type: 'APPLICATION_SERVICE', name: 'Src' },
      'system-context',
      { x: 10, y: 20 },
    );
    appendRelationAddInTimeLayer(ydoc, 't1', {
      id: 'r_bad',
      type: 'SERVING',
      source: 'el_src',
      target: 'el_gone',
    });
    yPatchViewEdgeRoute(ydoc, 'r_bad', {
      routingMode: 'manual',
      waypoints: [{ x: 1, y: 2 }],
    });
    const healed = archProjectFromYDoc(ydoc);
    expect(healed.views[0]!.viewEdges).toEqual([]);
    expect(archProjectFromYDoc(ydoc).views[0]!.viewEdges).toEqual([]);
  });

  it('self-heals orphaned viewEdges left after a slice relation disappears', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 't',
        elements: [
          { id: 'a', type: 'APPLICATION_SERVICE', name: 'A' },
          { id: 'b', type: 'APPLICATION_SERVICE', name: 'B' },
        ],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [
              { elementId: 'a', x: 0, y: 0 },
              { elementId: 'b', x: 300, y: 0 },
            ],
            viewEdges: [],
          },
        ],
      }),
    );
    // Simulate corruption: route patch wrote a viewEdge with no matching relation.
    yPatchViewEdgeRoute(ydoc, 'rel_orphan_xyz', {
      routingMode: 'manual',
      waypoints: [{ x: 1, y: 2 }],
    });
    const healed = archProjectFromYDoc(ydoc);
    expect(healed.views[0]!.viewEdges).toEqual([]);
    expect(archProjectFromYDoc(ydoc).views[0]!.viewEdges).toEqual([]);
  });

  it('parses viewEdges for slice-only elements placed only via viewPatches', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 't',
        elements: [],
        relations: [],
        views: [
          {
            id: 'system-context',
            name: 'System context',
            viewNodes: [],
            viewEdges: [],
          },
        ],
      }),
    );
    createTimeLayerInYDoc(ydoc, 't1', 'Slice');
    setActiveTimeLayerId(ydoc, 't1');
    appendElementAddInTimeLayer(
      ydoc,
      't1',
      { id: 'el_src', type: 'APPLICATION_SERVICE', name: 'Src' },
      'system-context',
      { x: 10, y: 20 },
    );
    appendElementAddInTimeLayer(
      ydoc,
      't1',
      { id: 'el_tgt', type: 'APPLICATION_SERVICE', name: 'Tgt' },
      'system-context',
      { x: 300, y: 20 },
    );
    appendRelationAddInTimeLayer(ydoc, 't1', {
      id: 'r_new',
      type: 'SERVING',
      source: 'el_src',
      target: 'el_tgt',
    });
    setActiveViewId(ydoc, 'system-context');
    yPatchViewEdgeRoute(ydoc, 'r_new', {
      routingMode: 'manual',
      waypoints: [{ x: 150, y: 0 }],
      sourceHandle: 'e',
      targetHandle: 'w',
    });
    expect(() => archProjectFromYDoc(ydoc)).not.toThrow();
    expect(renderViewFromYDoc(ydoc).edges.some((e) => (e.archRelationId ?? e.id) === 'r_new')).toBe(
      true,
    );
  });
});

// LW-FR-COL-001: two clients editing one view converge to the same persisted state.
// LW-FR-COL-005: simultaneous edits to different elements do not lose either.
describe('LW-FR-COL-001/005 two-client convergence', () => {
  it('two Yjs docs synced via updates converge: both contain both elements', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    ensureDocShape(docA);

    // Initial empty project on A; B starts from its own skeleton. NO pre-sync:
    // both clients create view 'default' in parallel. With the flat views root
    // (view:<id>:<field> keys) the CRDT merges field-by-field, so this used to
    // be the flaky case (nested per-view Y.Map LWW lost one side's viewNodes).
    replaceProjectInYDoc(
      docA,
      parseArchProjectValue({
        name: 'collab',
        elements: [],
        relations: [],
        views: [{ id: 'default', name: 'D', viewNodes: [], viewEdges: [] }],
      }),
    );
    ensureDocShape(docB);

    // Client A adds element "el-a" and places it in the default view.
    yWriteElement(docA, { id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'A' });
    yWriteViewNode(docA, { elementId: 'el-a', x: 10, y: 10 }, 'default');

    // Client B adds element "el-b" concurrently (before receiving A's update).
    yWriteElement(docB, { id: 'el-b', type: 'SYSTEM_SOFTWARE', name: 'B' });
    yWriteViewNode(docB, { elementId: 'el-b', x: 200, y: 10 }, 'default');

    // Exchange updates both ways until both converge (idempotent CRDT merge).
    for (let i = 0; i < 3; i++) {
      Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA)));
      Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB)));
    }

    const outA = archProjectFromYDoc(docA);
    const outB = archProjectFromYDoc(docB);
    // LW-FR-COL-001/005: both clients converge to the same element set.
    const idsA = outA.elements.map((e) => e.id).sort();
    const idsB = outB.elements.map((e) => e.id).sort();
    expect(idsA).toEqual(['el-a', 'el-b']);
    expect(idsB).toEqual(['el-a', 'el-b']);
    // Converged session state == persisted .archjson (COL-001 acceptance).
    const { writeFileSync, mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'col-'));
    const file = join(dir, 'm.archjson');
    writeFileSync(file, JSON.stringify(outA, null, 2));
    const { loadArchProject } = await import('@linked-workspace/arch-core');
    const fromDisk = loadArchProject(await (await import('node:fs/promises')).readFile(file, 'utf8'));
    expect(fromDisk.elements.map((e) => e.id).sort()).toEqual(idsA);
    // Both docs converge on the same view set AND both viewNodes in "default".
    expect(outA.views.map((v) => v.id).sort()).toEqual(outB.views.map((v) => v.id).sort());
    const defA = outA.views.find((v) => v.id === 'default')!;
    const defB = outB.views.find((v) => v.id === 'default')!;
    expect(defA.viewNodes.map((n) => n.elementId).sort()).toEqual(['el-a', 'el-b']);
    expect(defB.viewNodes.map((n) => n.elementId).sort()).toEqual(['el-a', 'el-b']);
  });
});

describe('A7 base layer without time layers', () => {
  it('upsertViewNodePatchInTimeLayer with layerId=base writes the baseline view node when no layers exist', () => {
    const ydoc = new Y.Doc();
    ensureDocShape(ydoc);
    replaceProjectInYDoc(
      ydoc,
      parseArchProjectValue({
        name: 't',
        elements: [{ id: 'a', type: 'APPLICATION_SERVICE', name: 'A' }],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'D',
            viewNodes: [{ elementId: 'a', x: 0, y: 0 }],
            viewEdges: [],
          },
        ],
      }),
    );
    expect(getActiveTimeLayerId(ydoc)).toBe('base');
    expect(archProjectFromYDoc(ydoc).timeLayers ?? []).toHaveLength(0);
    // Must not throw "Time layer not found: base" (A7).
    upsertViewNodePatchInTimeLayer(ydoc, 'base', 'default', 'a', { fill: '#FF0000' });
    const view = archProjectFromYDoc(ydoc).views.find((v) => v.id === 'default')!;
    expect(view.viewNodes.find((n) => n.elementId === 'a')?.fill).toBe('#FF0000');
    // Unknown non-base layer still throws.
    expect(() => upsertViewNodePatchInTimeLayer(ydoc, 'nope', 'default', 'a', {})).toThrow(
      /Time layer not found: nope/,
    );
  });
});
