// SPDX-License-Identifier: AGPL-3.0-only
import type {
  ArchElement,
  ArchProject,
  ArchView,
  ViewCompositeSymbol,
  ViewEdge,
  ViewNode,
} from '@linked-workspace/arch-core';
import { withGroupFrames, findView, resolveNodeStyle, resolveProfile } from '@linked-workspace/arch-core';
import {
  type ArchAspect,
  type ArchIcon,
  type ArchRelationType,
  type NodeKind,
  aspectForElementType,
  resolveFlowFromRelationType,
} from '@linked-workspace/arch-core';
import type { RenderEdge, RenderNode, RenderView } from '@linked-workspace/arch-core';
import {
  compositeDiagramId,
  containerFrameDiagramId,
  groupFrameDiagramId,
  parseSyntheticCompositeDiagramId,
} from '../composite-ids.js';
import { attachRoutedEdges } from './edge-routing.js';
export { compositeDiagramId, containerFrameDiagramId, groupFrameDiagramId, parseSyntheticCompositeDiagramId };

/**
 * Merge aspect defaults, project/view presentation layers, the view's
 * presentation profile (ADR-022 L2, lw-chg-032 P7.2) and viewNode overrides.
 * Cascade per field: viewNode -> view presentationDefaults -> project
 * presentationDefaults -> project aspectPresentation -> profile rule
 * (type -> aspect -> default) -> built-in fallback. Presentation is fully
 * view-driven; {@link DEFAULT_ASPECT_PRESENTATION} is only a last resort
 * when optional fields are omitted everywhere.
 */
export function mergedNodePresentation(
  aspect: ArchAspect,
  project: ArchProject,
  view: ArchView,
  vn: Pick<ViewNode, 'kind' | 'fill' | 'stroke' | 'icon' | 'fontSize'>,
  elementType: string,
): { kind: NodeKind; stroke: string; fill: string; icon: ArchIcon | null; fontSize?: number } {
  const profile = resolveProfile(project.presentationProfiles, view.profileId);
  return resolveNodeStyle({
    elementType,
    aspect,
    profile,
    viewNode: vn,
    viewDefaults: view.presentationDefaults,
    projectDefaults: project.presentationDefaults,
    aspectDefaults: project.aspectPresentation?.[aspect],
  });
}

function mergedCompositePresentation(
  aspect: ArchAspect,
  project: ArchProject,
  view: ArchView,
  cs: ViewCompositeSymbol,
  elementType: string,
): { kind: NodeKind; stroke: string; fill: string; icon: ArchIcon | null; fontSize?: number } {
  const vnLike = {
    kind: cs.kind,
    fill: cs.fill,
    stroke: cs.stroke,
    icon: cs.icon,
  };
  return mergedNodePresentation(aspect, project, view, vnLike, elementType);
}

/**
 * Project + view → flat `RenderView` for {@link import('./canvas.js').renderDiagram}.
 *
 * Semantic fields come from {@link ArchElement}; canvas presentation comes from the
 * view (`viewNodes`, `presentationDefaults`, composites) and project-level defaults.
 */
/** Controls visibility of slice-scoped {@link ViewCompositeSymbol}s (see `timeLayerScopeId`). */
export type ResolveRenderModelForViewOptions = {
  /**
   * `'base'` = canonical Base diagram (hide composites that belong to a single slice only).
   * A slice id = show only global composites plus composites scoped to that id.
   * Omit = no filtering (e.g. static export).
   */
  activeTimeLayerId?: 'base' | string;
};

function compositeVisibleForActiveLayer(
  cs: ViewCompositeSymbol,
  active?: ResolveRenderModelForViewOptions['activeTimeLayerId'],
): boolean {
  const scope = cs.timeLayerScopeId;
  if (!scope) return true;
  if (active === undefined) return true;
  if (active === 'base') return false;
  return scope === active;
}

function compositeByIdMap(composites: ViewCompositeSymbol[]): Map<string, ViewCompositeSymbol> {
  return new Map(composites.map((c) => [c.id, c]));
}

function parentFrameId(compositeId: string, composites: ViewCompositeSymbol[]): string | null {
  for (const c of composites) {
    if ((c.layoutMode ?? 'bundle') === 'frame' && (c.memberCompositeIds ?? []).includes(compositeId)) {
      return c.id;
    }
  }
  return null;
}

function nestingDepth(compositeId: string, composites: ViewCompositeSymbol[]): number {
  let depth = 0;
  let cur: string | null = compositeId;
  while (cur) {
    const p = parentFrameId(cur, composites);
    if (!p) break;
    depth++;
    cur = p;
  }
  return depth;
}

function hasCollapsedAncestor(
  compositeId: string,
  composites: ViewCompositeSymbol[],
  byId: Map<string, ViewCompositeSymbol>,
): boolean {
  let cur: string | null = compositeId;
  while (cur) {
    const p = parentFrameId(cur, composites);
    if (!p) return false;
    const parent = byId.get(p);
    if (parent?.collapsed) return true;
    cur = p;
  }
  return false;
}

function subtreeElementIds(cs: ViewCompositeSymbol, byId: Map<string, ViewCompositeSymbol>): Set<string> {
  const out = new Set(cs.memberElementIds);
  for (const cid of cs.memberCompositeIds ?? []) {
    const child = byId.get(cid);
    if (child) for (const e of subtreeElementIds(child, byId)) out.add(e);
  }
  return out;
}

function subtreeCompositeIds(cs: ViewCompositeSymbol, byId: Map<string, ViewCompositeSymbol>): Set<string> {
  const out = new Set<string>();
  for (const cid of cs.memberCompositeIds ?? []) {
    out.add(cid);
    const child = byId.get(cid);
    if (child) for (const id of subtreeCompositeIds(child, byId)) out.add(id);
  }
  return out;
}

export function resolveRenderModel(
  project: ArchProject,
  viewId?: string,
  opts?: ResolveRenderModelForViewOptions,
): RenderView {
  const view = findView(project, viewId);
  return resolveRenderModelForView(project, view, opts);
}

export function resolveRenderModelForView(
  project: ArchProject,
  view: ArchView,
  opts?: ResolveRenderModelForViewOptions,
): RenderView {
  const elementById = new Map(project.elements.map((e) => [e.id, e]));
  const relationById = new Map(project.relations.map((r) => [r.id, r]));

  const composites = (view.compositeSymbols ?? []).filter((c) =>
    compositeVisibleForActiveLayer(c, opts?.activeTimeLayerId),
  );
  const byId = compositeByIdMap(composites);
  const frameComposites = composites.filter((c) => (c.layoutMode ?? 'bundle') === 'frame');
  const bundleComposites = composites.filter((c) => (c.layoutMode ?? 'bundle') !== 'frame');
  const hiddenMembers = new Set(bundleComposites.flatMap((c) => c.memberElementIds));

  for (const cs of frameComposites) {
    if (!cs.collapsed) continue;
    for (const e of subtreeElementIds(cs, byId)) hiddenMembers.add(e);
  }

  const hiddenFrameIds = new Set<string>();
  for (const cs of frameComposites) {
    if (hasCollapsedAncestor(cs.id, frameComposites, byId)) hiddenFrameIds.add(cs.id);
  }
  for (const cs of frameComposites) {
    if (!cs.collapsed) continue;
    for (const cid of subtreeCompositeIds(cs, byId)) hiddenFrameIds.add(cid);
  }

  const visibleFrames = frameComposites
    .filter((cs) => !hiddenFrameIds.has(cs.id))
    .sort(
      (a, b) =>
        nestingDepth(a.id, frameComposites) - nestingDepth(b.id, frameComposites) ||
        b.width * b.height - a.width * a.height,
    );

  const nodes: RenderNode[] = [];
  const viewNodeIdToLocalId = new Map<string, string>();
  const elementIdToDiagramId = new Map<string, string>();

  for (const cs of visibleFrames) {
    const syntheticId = groupFrameDiagramId(view.id, cs.id);
    const aspect: ArchAspect = 'application';
    const pres = mergedCompositePresentation(aspect, project, view, cs, 'GROUPING');
    const node: RenderNode = {
      id: syntheticId,
      type: 'GROUPING',
      title: cs.domainLabel,
      subtitle: '',
      x: cs.x,
      y: cs.y,
      kind: pres.kind,
      strokeColor: pres.stroke,
      bodyFill: pres.fill,
      decorativeIcon: pres.icon,
      width: cs.width,
      height: cs.height,
    };
    if (cs.collapsed) node.collapsed = true;
    if (cs.documentation !== undefined && cs.documentation.length > 0) {
      node.properties = { ...(node.properties ?? {}), documentation: cs.documentation };
    }
    nodes.push(node);
  }

  // lw-chg-021 AC-3 (friction F5): view.containers are frames as well; draw them
  // through the same GROUPING path, under the member nodes.
  for (const c of view.containers ?? []) {
    const pres = mergedNodePresentation('application', project, view, {}, 'GROUPING');
    nodes.push({
      id: containerFrameDiagramId(view.id, c.id),
      type: 'GROUPING',
      title: c.label,
      subtitle: '',
      x: c.x,
      y: c.y,
      kind: pres.kind,
      strokeColor: pres.stroke,
      bodyFill: pres.fill,
      decorativeIcon: pres.icon,
      width: c.width,
      height: c.height,
    });
  }

  for (const vn of withGroupFrames(project, view)) {
    if (hiddenMembers.has(vn.elementId)) continue;

    const element = elementById.get(vn.elementId);
    if (!element) continue;

    const localId = vn.id ?? vn.elementId;
    const pres = mergedNodePresentation(
      aspectForElementType(element.type),
      project,
      view,
      vn,
      element.type,
    );
    const node = buildDiagramNodeFromElement(element, vn, localId, pres);
    if (vn.width !== undefined) node.width = vn.width;
    if (vn.height !== undefined) node.height = vn.height;
    if (pres.fontSize !== undefined) node.fontSize = pres.fontSize;

    nodes.push(node);
    viewNodeIdToLocalId.set(localId, localId);
    viewNodeIdToLocalId.set(vn.elementId, localId);
    elementIdToDiagramId.set(vn.elementId, localId);
  }

  for (const cs of bundleComposites) {
    const syntheticId = compositeDiagramId(view.id, cs.id);
    const aspect: ArchAspect = 'application';
    const pres = mergedCompositePresentation(aspect, project, view, cs, 'DOMAIN_AGGREGATE');
    const node: RenderNode = {
      id: syntheticId,
      type: 'DOMAIN_AGGREGATE',
      title: cs.domainLabel,
      subtitle: '',
      x: cs.x,
      y: cs.y,
      kind: pres.kind,
      strokeColor: pres.stroke,
      bodyFill: pres.fill,
      decorativeIcon: pres.icon,
      width: cs.width,
      height: cs.height,
    };
    if (cs.documentation !== undefined && cs.documentation.length > 0) {
      node.properties = { ...(node.properties ?? {}), documentation: cs.documentation };
    }
    nodes.push(node);
    for (const mid of cs.memberElementIds) {
      elementIdToDiagramId.set(mid, syntheticId);
    }
  }

  for (const cs of frameComposites) {
    if (!cs.collapsed || hasCollapsedAncestor(cs.id, frameComposites, byId)) continue;
    const syntheticId = groupFrameDiagramId(view.id, cs.id);
    for (const eid of subtreeElementIds(cs, byId)) {
      elementIdToDiagramId.set(eid, syntheticId);
    }
  }

  const edges: RenderEdge[] = [];
  for (const ve of view.viewEdges) {
    const relation = relationById.get(ve.relationId);
    if (!relation) continue;

    const srcEl = relation.source;
    const tgtEl = relation.target;
    const source =
      elementIdToDiagramId.get(srcEl) ??
      viewNodeIdToLocalId.get(ve.source ?? srcEl) ??
      (ve.source ?? srcEl);
    const target =
      elementIdToDiagramId.get(tgtEl) ??
      viewNodeIdToLocalId.get(ve.target ?? tgtEl) ??
      (ve.target ?? tgtEl);

    // Drop only edges that collapse to the same diagram node because of a composite
    // hiding two distinct elements — keep legitimate self-loops (same element).
    if (source === target && srcEl !== tgtEl) continue;

    const edge: RenderEdge = {
      id: ve.id ?? relation.id,
      source,
      target,
      label: edgeLabel(relation.label, ve.label),
      relationType: relation.type as ArchRelationType,
      flow: ve.flow ?? resolveFlowFromRelationType(relation.type as ArchRelationType),
      archRelationId: relation.id,
    };
    if (ve.routing !== undefined) edge.routing = ve.routing;
    else if (view.edgeRouting !== undefined) edge.routing = view.edgeRouting;
    if (ve.sourceHandle !== undefined) edge.sourceHandle = ve.sourceHandle;
    if (ve.targetHandle !== undefined) edge.targetHandle = ve.targetHandle;
    if (ve.routingMode !== undefined) edge.routingMode = ve.routingMode;
    if (ve.waypoints !== undefined) edge.waypoints = ve.waypoints.map((p) => ({ x: p.x, y: p.y }));
    if (ve.routeAnchors !== undefined) edge.routeAnchors = { ...ve.routeAnchors };
    if (relation.properties && Object.keys(relation.properties).length > 0) {
      edge.properties = relation.properties;
    }
    edges.push(edge);
  }

  const spec: RenderView = { nodes, edges };
  // lw-chg-032 P8.6 (ADR-022 step 5, design section F): wire the
  // profile-selected EdgeRouter into the render model. The routes are computed
  // once here (with the P8.1 per-edge signature memo) and attached to each
  // edge as the in-memory `routed` field, so canvas drawing, hit testing and
  // PNG/SVG export all read the same polylines. Never persisted: the write
  // paths pick their fields explicitly.
  attachRoutedEdges(spec, resolveProfile(project.presentationProfiles, view.profileId));
  return spec;
}

function buildDiagramNodeFromElement(
  element: ArchElement,
  vn: ViewNode,
  localId: string,
  pres: ReturnType<typeof mergedNodePresentation>,
): RenderNode {
  const node: RenderNode = {
    id: localId,
    type: element.type,
    title: vnTitle(element.name, vn),
    subtitle: vnSubtitle(element.description, vn),
    x: vn.x,
    y: vn.y,
    kind: pres.kind,
    strokeColor: pres.stroke,
    bodyFill: pres.fill,
    decorativeIcon: pres.icon,
    archElementId: element.id,
  };
  if (element.properties && Object.keys(element.properties).length > 0) {
    node.properties = element.properties;
  }
  if (element.documentation !== undefined && element.documentation.length > 0) {
    node.properties = {
      ...(node.properties ?? {}),
      documentation: element.documentation,
    };
  }
  return node;
}

function vnTitle(elementName: string, vn: ViewNode): string {
  return elementName.length > 0 ? elementName : (vn.id ?? vn.elementId);
}

function vnSubtitle(elementDescription: string | undefined, vn: ViewNode): string {
  if (vn.sublabel !== undefined) return vn.sublabel;
  return elementDescription ?? '';
}

function edgeLabel(relationLabel: string | undefined, viewEdgeLabel: ViewEdge['label']): string {
  if (viewEdgeLabel !== undefined) return viewEdgeLabel;
  return relationLabel ?? '';
}
