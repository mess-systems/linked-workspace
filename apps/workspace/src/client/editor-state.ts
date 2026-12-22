// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P9 (ADR-022 step 6): the hybrid RenderView canvas state split
 * into three separate states.
 *
 * The render resolver hands the client one hybrid RenderView whose nodes and
 * edges mix three ADR-022 layers. This module is the client-side contract for
 * the split:
 *
 * - model (L0, semantic): element/relation identity and meaning - type, title,
 *   label, properties, relation type, time-layer lineage ids.
 * - layout (L1, geometry): positions, sizes, ports, manual waypoints, frame
 *   collapse, and the derived in-memory routed polyline (never persisted).
 * - style (L2, presentation): kind, fill, stroke, icon, font size, edge
 *   routing/flow overrides and time-layer emphasis.
 *
 * `ui.spec` stays as the DERIVED composition of the three states, refreshed
 * only at the render boundary (`applyRenderView`) where a resolved payload
 * arrives (Y.Doc subscription, view switch, timeline lens). The other client
 * modules keep reading a RenderView unchanged. The write path composes the
 * states back into element + viewNode on save: the boundary composition
 * (composeRenderView) feeds the derived RenderNode/RenderEdge to
 * writeNodeV2/writeEdgeV2 in packages/arch-collab/src/y-arch-sync.ts, which
 * already write the L0 fields into the element/relation maps and the L1/L2
 * fields into the viewNode/viewEdge maps.
 *
 * Field classification notes:
 * - `flow` sits in style: per design G.2 the semantic flow stays on the
 *   relation type in ARCH_RELATION_TYPES (L0); the per-viewEdge override
 *   carried by RenderEdge.flow only selects how the edge renders in this view.
 * - `fontSize` sits in style: L1 is geometry only; title size is presentation.
 * - `collapsed` sits in layout: it is stored on the viewNode and controls
 *   member visibility (container geometry), not colour or shape.
 * - `routed` sits in layout as derived geometry: attached by the router
 *   wiring, world coordinates, never persisted to .archjson or the Y.Doc.
 *
 * The slices share field value references with the derived spec (no deep
 * copies). Local-only preview mutations that paint a derived spec node in
 * place (e.g. the color palette live preview) therefore do not write back
 * into the slices; the next payload re-derives all three states, exactly like
 * the pre-split code re-derived ui.spec.
 */
import type { RenderEdge, RenderNode, RenderView } from '@linked-workspace/arch-core';

/** L0 semantic node state (element identity and meaning). */
export type ModelNodeState = Pick<
  RenderNode,
  'id' | 'type' | 'title' | 'subtitle' | 'properties' | 'archElementId'
>;
/** L1 geometric node state (position, size, container collapse). */
export type LayoutNodeState = Pick<RenderNode, 'x' | 'y' | 'width' | 'height' | 'collapsed'>;
/** L2 presentation node state (shape, colours, icon, title size, emphasis). */
export type StyleNodeState = Pick<
  RenderNode,
  'kind' | 'bodyFill' | 'strokeColor' | 'decorativeIcon' | 'fontSize' | 'timeLayerVisual'
>;

/** L0 semantic edge state (relation identity and meaning). */
export type ModelEdgeState = Pick<
  RenderEdge,
  'id' | 'source' | 'target' | 'label' | 'properties' | 'relationType' | 'archRelationId'
>;
/** L1 geometric edge state (ports, manual route, derived routed polyline). */
export type LayoutEdgeState = Pick<
  RenderEdge,
  'sourceHandle' | 'targetHandle' | 'routingMode' | 'waypoints' | 'routeAnchors' | 'routed'
>;
/** L2 presentation edge state (flow and routing overrides, emphasis). */
export type StyleEdgeState = Pick<RenderEdge, 'flow' | 'routing' | 'timeLayerVisual'>;

/**
 * The three split editor states. The model slice carries the render order
 * (z-order / hit-testing semantics of the arrays); layout and style are keyed
 * by id and looked up through it.
 */
export interface EditorModelState {
  nodeOrder: string[];
  edgeOrder: string[];
  nodes: Map<string, ModelNodeState>;
  edges: Map<string, ModelEdgeState>;
}
export interface EditorLayoutState {
  nodes: Map<string, LayoutNodeState>;
  edges: Map<string, LayoutEdgeState>;
}
export interface EditorStyleState {
  nodes: Map<string, StyleNodeState>;
  edges: Map<string, StyleEdgeState>;
}

export function emptyEditorModelState(): EditorModelState {
  return { nodeOrder: [], edgeOrder: [], nodes: new Map(), edges: new Map() };
}
export function emptyEditorLayoutState(): EditorLayoutState {
  return { nodes: new Map(), edges: new Map() };
}
export function emptyEditorStyleState(): EditorStyleState {
  return { nodes: new Map(), edges: new Map() };
}

/** Decompose a hybrid RenderView into the three split states (lossless). */
export function splitRenderView(spec: RenderView): {
  model: EditorModelState;
  layout: EditorLayoutState;
  style: EditorStyleState;
} {
  const model = emptyEditorModelState();
  const layout = emptyEditorLayoutState();
  const style = emptyEditorStyleState();
  for (const n of spec.nodes) {
    model.nodeOrder.push(n.id);
    const m: ModelNodeState = { id: n.id, type: n.type, title: n.title, subtitle: n.subtitle };
    if (n.properties !== undefined) m.properties = n.properties;
    if (n.archElementId !== undefined) m.archElementId = n.archElementId;
    model.nodes.set(n.id, m);
    const l: LayoutNodeState = { x: n.x, y: n.y };
    if (n.width !== undefined) l.width = n.width;
    if (n.height !== undefined) l.height = n.height;
    if (n.collapsed !== undefined) l.collapsed = n.collapsed;
    layout.nodes.set(n.id, l);
    const s: StyleNodeState = {};
    if (n.kind !== undefined) s.kind = n.kind;
    if (n.bodyFill !== undefined) s.bodyFill = n.bodyFill;
    if (n.strokeColor !== undefined) s.strokeColor = n.strokeColor;
    if (n.decorativeIcon !== undefined) s.decorativeIcon = n.decorativeIcon;
    if (n.fontSize !== undefined) s.fontSize = n.fontSize;
    if (n.timeLayerVisual !== undefined) s.timeLayerVisual = n.timeLayerVisual;
    style.nodes.set(n.id, s);
  }
  for (const e of spec.edges) {
    model.edgeOrder.push(e.id);
    const m: ModelEdgeState = { id: e.id, source: e.source, target: e.target, label: e.label };
    if (e.properties !== undefined) m.properties = e.properties;
    if (e.relationType !== undefined) m.relationType = e.relationType;
    if (e.archRelationId !== undefined) m.archRelationId = e.archRelationId;
    model.edges.set(e.id, m);
    const l: LayoutEdgeState = {};
    if (e.sourceHandle !== undefined) l.sourceHandle = e.sourceHandle;
    if (e.targetHandle !== undefined) l.targetHandle = e.targetHandle;
    if (e.routingMode !== undefined) l.routingMode = e.routingMode;
    if (e.waypoints !== undefined) l.waypoints = e.waypoints;
    if (e.routeAnchors !== undefined) l.routeAnchors = e.routeAnchors;
    if (e.routed !== undefined) l.routed = e.routed;
    layout.edges.set(e.id, l);
    const s: StyleEdgeState = {};
    if (e.flow !== undefined) s.flow = e.flow;
    if (e.routing !== undefined) s.routing = e.routing;
    if (e.timeLayerVisual !== undefined) s.timeLayerVisual = e.timeLayerVisual;
    style.edges.set(e.id, s);
  }
  return { model, layout, style };
}

/**
 * Compose the three split states back into the hybrid RenderView the render
 * pipeline and the write path consume. Render order follows the model slice;
 * layout/style entries are looked up by id (missing entries compose as empty).
 */
export function composeRenderView(
  model: EditorModelState,
  layout: EditorLayoutState,
  style: EditorStyleState,
): RenderView {
  const nodes: RenderNode[] = model.nodeOrder.map((id) => {
    const m = model.nodes.get(id);
    if (!m) throw new Error(`composeRenderView: no model state for node ${id}`);
    const l = layout.nodes.get(id);
    const s = style.nodes.get(id);
    return { ...m, ...(l ?? {}), ...(s ?? {}) } as RenderNode;
  });
  const edges: RenderEdge[] = model.edgeOrder.map((id) => {
    const m = model.edges.get(id);
    if (!m) throw new Error(`composeRenderView: no model state for edge ${id}`);
    const l = layout.edges.get(id);
    const s = style.edges.get(id);
    return { ...m, ...(l ?? {}), ...(s ?? {}) } as RenderEdge;
  });
  return { nodes, edges };
}

/**
 * The minimal state shape the render boundary needs. Structurally satisfied
 * by the collab ui state (context.ts createUiState).
 */
export interface RenderBoundaryState {
  model: EditorModelState;
  layout: EditorLayoutState;
  style: EditorStyleState;
  spec: RenderView;
  specRevision: number;
}

/**
 * Render-boundary write: store the incoming resolved payload as the three
 * authoritative split states and re-derive ui.spec from them. Every place
 * that used to assign ui.spec directly goes through this function, so the
 * hybrid RenderView exists only as a derived composition.
 */
export function applyRenderView(state: RenderBoundaryState, spec: RenderView): void {
  const { model, layout, style } = splitRenderView(spec);
  state.model = model;
  state.layout = layout;
  state.style = style;
  state.spec = composeRenderView(model, layout, style);
  state.specRevision += 1;
}
