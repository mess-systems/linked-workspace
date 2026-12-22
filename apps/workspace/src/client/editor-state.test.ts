// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P9 (ADR-022 step 6) unit tests for the editor state split
 * (editor-state.ts). P9 is a pure refactor: the composition of the three
 * split states must reproduce the hybrid RenderView exactly, so the render
 * pipeline, the other client modules and the write path
 * (writeNodeV2/writeEdgeV2) see no difference. The end-to-end evidence is the
 * P0 fingerprint test and the golden render parity tests; these tests pin the
 * split/compose contract itself.
 */
import { describe, expect, it } from 'vitest';
import {
  parseArchProjectValue,
  type RenderEdge,
  type RenderNode,
  type RenderView,
} from '@linked-workspace/arch-core';
import { resolveRenderModel } from '@linked-workspace/arch-render';
import {
  applyRenderView,
  composeRenderView,
  emptyEditorLayoutState,
  emptyEditorModelState,
  emptyEditorStyleState,
  splitRenderView,
  type RenderBoundaryState,
} from './editor-state.js';

function fullyLoadedSpec(): RenderView {
  const node: RenderNode = {
    id: 'n1',
    type: 'APPLICATION_COMPONENT',
    title: 'Shop',
    subtitle: 'frontend',
    x: 10,
    y: 20,
    properties: { tier: 'edge' },
    kind: 'rect',
    bodyFill: '#FFFFFF',
    strokeColor: '#000000',
    decorativeIcon: null,
    width: 120,
    height: 60,
    fontSize: 13,
    archElementId: 'el-1',
    timeLayerVisual: 'emphasis',
    collapsed: false,
  };
  const edge: RenderEdge = {
    id: 'e1',
    source: 'n1',
    target: 'n2',
    label: 'reads',
    properties: { proto: 'https' },
    relationType: 'SERVING',
    flow: 'data',
    routing: 'straight',
    archRelationId: 'rel-1',
    timeLayerVisual: 'muted',
    sourceHandle: 'right',
    targetHandle: 'left',
    routingMode: 'manual',
    waypoints: [{ x: 5, y: 6 }],
    routeAnchors: { sx: 1, sy: 2, tx: 3, ty: 4 },
    routed: {
      points: [{ x: 0, y: 0 }, { x: 9, y: 9 }],
      sourcePort: { x: 0, y: 0 },
      targetPort: { x: 9, y: 9 },
      labelRect: { x: 4, y: 4, w: 10, h: 6 },
      manual: true,
      style: 'orthogonal',
    },
  };
  const second: RenderNode = {
    id: 'n2',
    type: 'DATA_OBJECT',
    title: 'DB',
    subtitle: '',
    x: 300,
    y: 400,
  };
  return { nodes: [node, second], edges: [edge] };
}

describe('lw-chg-032 P9 editor state split', () => {
  it('compose(split(spec)) reproduces a fully loaded spec exactly', () => {
    const spec = fullyLoadedSpec();
    const { model, layout, style } = splitRenderView(spec);
    expect(composeRenderView(model, layout, style)).toStrictEqual(spec);
  });

  it('compose(split(spec)) reproduces an empty spec exactly', () => {
    const spec: RenderView = { nodes: [], edges: [] };
    const { model, layout, style } = splitRenderView(spec);
    expect(composeRenderView(model, layout, style)).toStrictEqual(spec);
  });

  it('compose(split(spec)) reproduces a resolver-produced render view exactly', () => {
    const project = parseArchProjectValue({
      name: 'split-round-trip',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'DATA_OBJECT', name: 'B' },
      ],
      relations: [{ id: 'r1', type: 'SERVING', source: 'a', target: 'b', label: 'serves' }],
      views: [
        {
          id: 'default',
          name: 'Default',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0, width: 140, height: 70, fill: '#FFEEBB', kind: 'rect' },
            { elementId: 'b', x: 300, y: 200 },
          ],
          viewEdges: [
            {
              relationId: 'r1',
              sourceHandle: 'right',
              targetHandle: 'left',
              routing: 'straight',
              waypoints: [{ x: 150, y: 100 }],
              routingMode: 'manual',
            },
          ],
        },
      ],
    });
    const spec = resolveRenderModel(project, 'default');
    expect(spec.nodes.length).toBe(2);
    expect(spec.edges.length).toBe(1);
    const { model, layout, style } = splitRenderView(spec);
    expect(composeRenderView(model, layout, style)).toStrictEqual(spec);
  });

  it('split classifies fields into model (L0), layout (L1) and style (L2)', () => {
    const spec = fullyLoadedSpec();
    const { model, layout, style } = splitRenderView(spec);

    const m = model.nodes.get('n1');
    expect(m).toMatchObject({
      id: 'n1',
      type: 'APPLICATION_COMPONENT',
      title: 'Shop',
      subtitle: 'frontend',
      archElementId: 'el-1',
    });
    expect(m?.properties).toEqual({ tier: 'edge' });
    expect(m).not.toHaveProperty('x');
    expect(m).not.toHaveProperty('kind');

    const l = layout.nodes.get('n1');
    expect(l).toMatchObject({ x: 10, y: 20, width: 120, height: 60, collapsed: false });
    expect(l).not.toHaveProperty('title');
    expect(l).not.toHaveProperty('bodyFill');

    const s = style.nodes.get('n1');
    expect(s).toMatchObject({
      kind: 'rect',
      bodyFill: '#FFFFFF',
      strokeColor: '#000000',
      fontSize: 13,
      timeLayerVisual: 'emphasis',
    });
    expect(s?.decorativeIcon).toBeNull();
    expect(s).not.toHaveProperty('x');
    expect(s).not.toHaveProperty('type');

    const me = model.edges.get('e1');
    expect(me).toMatchObject({
      id: 'e1',
      source: 'n1',
      target: 'n2',
      label: 'reads',
      relationType: 'SERVING',
      archRelationId: 'rel-1',
    });
    expect(me).not.toHaveProperty('routing');
    expect(me).not.toHaveProperty('waypoints');

    const le = layout.edges.get('e1');
    expect(le).toMatchObject({
      sourceHandle: 'right',
      targetHandle: 'left',
      routingMode: 'manual',
    });
    expect(le?.waypoints).toEqual([{ x: 5, y: 6 }]);
    expect(le?.routed?.style).toBe('orthogonal');
    expect(le).not.toHaveProperty('flow');

    const se = style.edges.get('e1');
    expect(se).toMatchObject({ flow: 'data', routing: 'straight', timeLayerVisual: 'muted' });
    expect(se).not.toHaveProperty('sourceHandle');
    expect(se).not.toHaveProperty('label');
  });

  it('split preserves render order (z-order) in the model slice', () => {
    const spec = fullyLoadedSpec();
    const { model } = splitRenderView(spec);
    expect(model.nodeOrder).toEqual(['n1', 'n2']);
    expect(model.edgeOrder).toEqual(['e1']);
    const composed = composeRenderView(model, emptyEditorLayoutState(), emptyEditorStyleState());
    expect(composed.nodes.map((n) => n.id)).toEqual(['n1', 'n2']);
  });

  it('applyRenderView stores the three states, re-derives spec and bumps the revision', () => {
    const state: RenderBoundaryState = {
      model: emptyEditorModelState(),
      layout: emptyEditorLayoutState(),
      style: emptyEditorStyleState(),
      spec: { nodes: [], edges: [] },
      specRevision: 0,
    };
    const spec = fullyLoadedSpec();
    applyRenderView(state, spec);
    expect(state.specRevision).toBe(1);
    expect(state.spec).toStrictEqual(spec);
    expect(state.model.nodeOrder).toEqual(['n1', 'n2']);
    expect(state.layout.nodes.get('n1')).toMatchObject({ x: 10, y: 20 });
    expect(state.style.nodes.get('n1')).toMatchObject({ kind: 'rect' });

    const next: RenderView = { nodes: [spec.nodes[1]!], edges: [] };
    applyRenderView(state, next);
    expect(state.specRevision).toBe(2);
    expect(state.spec).toStrictEqual(next);
    expect(state.model.nodeOrder).toEqual(['n2']);
  });
});
