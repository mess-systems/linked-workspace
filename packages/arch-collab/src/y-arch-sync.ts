// SPDX-License-Identifier: AGPL-3.0-only
import type { Doc as YDoc, Map as YMap, YMapEvent } from 'yjs';
import { z } from 'zod';
import type {
  ArchElement,
  ArchProject,
  ArchRelation,
  ArchTimeLayer,
  ArchView,
  TimeLayerElementDelta,
  TimeLayerRelationDelta,
  ViewCompositeSymbol,
  ViewEdge,
  ViewNode,
} from './schema/arch-project.js';
import {
  DEFAULT_VIEW_ID,
  archTimeLayerSchema,
  parseArchProjectValue,
  timeLayerDeltasBlobSchema,
  viewCompositeSymbolSchema,
} from './schema/arch-project.js';
import type { DiagramEdge, DiagramNode, DiagramSpec } from './schema/diagram-spec.js';
import { diagramSpecToArchProject, parseArchJsonValue } from './schema/diagram-spec.js';
import { revalidateSpec } from './document/diagram-document.js';
import { NODE_HEIGHT, NODE_WIDTH } from './editor/constants.js';
import { composeTimeLayeredProject } from './schema/compose-time-layers.js';
import { parseSyntheticCompositeDiagramId, resolveRenderModel } from './editor/render-view.js';
import {
  computeCompareGhostDiagramSpec,
  computePositionGhostNodes,
  resolveRenderModelWithTimeLayers,
} from './editor/time-layer-resolve.js';
import {
  VIEW_KEY_COMPOSITES,
  VIEW_KEY_EDGE_ROUTING,
  VIEW_KEY_EDGES,
  VIEW_KEY_NAME,
  VIEW_KEY_NODES,
  createSiblingMap,
  edgesMap,
  elementsMap,
  isYMapLike,
  metaMap,
  nodesMap,
  relationsMap,
  timeLayersMap,
  viewsRoot,
} from './y-arch-keys.js';

const compositesArraySchema = z.array(viewCompositeSymbolSchema);

function readCompositesFromView(vm: YMap<unknown>): ViewCompositeSymbol[] {
  const raw = vm.get(VIEW_KEY_COMPOSITES);
  if (typeof raw !== 'string' || raw.trim().length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const r = compositesArraySchema.safeParse(parsed);
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

function writeCompositesToView(vm: YMap<unknown>, list: ViewCompositeSymbol[]): void {
  if (list.length === 0) vm.delete(VIEW_KEY_COMPOSITES);
  else vm.set(VIEW_KEY_COMPOSITES, JSON.stringify(list));
}

function readTimeLayersFromYDoc(ydoc: YDoc): ArchTimeLayer[] | undefined {
  const root = timeLayersMap(ydoc);
  const out: ArchTimeLayer[] = [];
  root.forEach((val, id) => {
    if (!isYMapLike(val)) return;
    const label = String(val.get('label') ?? id);
    const orderIndex = Number(val.get('orderIndex'));
    const vis = val.get('visible');
    const dj = val.get('deltasJson');
    let body: {
      elementDeltas: TimeLayerElementDelta[];
      relationDeltas: TimeLayerRelationDelta[];
      viewPatches: ArchTimeLayer['viewPatches'];
    } = {
      elementDeltas: [],
      relationDeltas: [],
      viewPatches: undefined,
    };
    if (typeof dj === 'string' && dj.length > 0) {
      try {
        const parsed: unknown = JSON.parse(dj);
        const pr = timeLayerDeltasBlobSchema.safeParse(parsed);
        if (pr.success) {
          body = {
            elementDeltas: pr.data.elementDeltas,
            relationDeltas: pr.data.relationDeltas,
            viewPatches: pr.data.viewPatches,
          };
        }
      } catch {
        /* ignore corrupt blob */
      }
    }
    const layer = {
      id,
      label,
      orderIndex: Number.isFinite(orderIndex) ? orderIndex : 0,
      visible: vis === false ? false : undefined,
      elementDeltas: body.elementDeltas,
      relationDeltas: body.relationDeltas,
      viewPatches: body.viewPatches,
    };
    const full = archTimeLayerSchema.safeParse(layer);
    if (full.success) out.push(full.data);
  });
  if (out.length === 0) return undefined;
  out.sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
  return out;
}

function writeTimeLayersToYDoc(ydoc: YDoc, layers: ArchTimeLayer[] | undefined): void {
  const root = timeLayersMap(ydoc);
  root.clear();
  if (!layers?.length) return;
  for (const tl of layers) {
    const inner = createSiblingMap<unknown>(root);
    root.set(tl.id, inner);
    inner.set('label', tl.label);
    inner.set('orderIndex', tl.orderIndex);
    if (tl.visible === false) inner.set('visible', false);
    else inner.delete('visible');
    const blob = {
      elementDeltas: tl.elementDeltas,
      relationDeltas: tl.relationDeltas,
      viewPatches: tl.viewPatches ?? {},
    };
    inner.set('deltasJson', JSON.stringify(blob));
  }
}

/** Empty docs may have meta version 2 without any view maps; collab assumes at least `default`. */
function ensureDefaultViewSkeleton(ydoc: YDoc): void {
  const root = viewsRoot(ydoc);
  if (root.size > 0) return;
  const vm = createSiblingMap<unknown>(root);
  root.set(DEFAULT_VIEW_ID, vm);
  vm.set(VIEW_KEY_NAME, 'Default View');
  const vn = createSiblingMap<unknown>(vm);
  vm.set(VIEW_KEY_NODES, vn);
  const ve = createSiblingMap<unknown>(vm);
  vm.set(VIEW_KEY_EDGES, ve);
}

function activeViewId(ydoc: YDoc): string {
  const raw = metaMap(ydoc).get('activeViewId');
  if (typeof raw === 'string' && raw.length > 0) return raw;
  return DEFAULT_VIEW_ID;
}

function isWireV2(ydoc: YDoc): boolean {
  const v = metaMap(ydoc).get('version');
  return v === 2;
}

function hasLegacyFlatContent(ydoc: YDoc): boolean {
  return nodesMap(ydoc).size > 0 || edgesMap(ydoc).size > 0;
}

function readFlatDiagramSpecFromYMaps(ydoc: YDoc): DiagramSpec {
  const nodesRoot = nodesMap(ydoc);
  const edgesRoot = edgesMap(ydoc);
  const nodes: DiagramNode[] = [];
  nodesRoot.forEach((val, id) => {
    if (isYMapLike(val)) nodes.push(readNodeFromY(id, val as YMap<unknown>));
  });

  const edges: DiagramEdge[] = [];
  edgesRoot.forEach((val, id) => {
    if (isYMapLike(val)) edges.push(readEdgeFromY(id, val as YMap<unknown>));
  });

  return parseArchJsonValue({ nodes, edges });
}

const DEFAULT_COLLAB_PROJECT_NAME = 'Untitled project';

/** Ensure meta fields exist; optionally promote legacy flat maps to v2 ArchProject wire shape. */
export function ensureDocShape(ydoc: YDoc): void {
  ydoc.transact(() => {
    const m = metaMap(ydoc);
    if (m.get('activeViewId') === undefined) {
      m.set('activeViewId', DEFAULT_VIEW_ID);
    }
    if (m.get('activeTimeLayerId') === undefined) {
      m.set('activeTimeLayerId', 'base');
    }
    if (m.get('version') === 1 && hasLegacyFlatContent(ydoc)) {
      const spec = readFlatDiagramSpecFromYMaps(ydoc);
      const project = diagramSpecToArchProject(spec, projectNameFromMeta(ydoc));
      writeArchProjectToYDoc(ydoc, project);
    }
    m.set('version', 2);
    ensureDefaultViewSkeleton(ydoc);
  });
}

function projectNameFromMeta(ydoc: YDoc): string {
  const n = metaMap(ydoc).get('name');
  return typeof n === 'string' && n.length > 0 ? n : DEFAULT_COLLAB_PROJECT_NAME;
}

function writeArchProjectToYDoc(ydoc: YDoc, project: ArchProject): void {
  nodesMap(ydoc).clear();
  edgesMap(ydoc).clear();
  elementsMap(ydoc).clear();
  relationsMap(ydoc).clear();
  viewsRoot(ydoc).clear();
  timeLayersMap(ydoc).clear();

  const elRoot = elementsMap(ydoc);
  for (const el of project.elements) {
    const inner = createSiblingMap<unknown>(elRoot);
    elRoot.set(el.id, inner);
    writeElementFields(inner, el);
  }

  const relRoot = relationsMap(ydoc);
  for (const rel of project.relations) {
    const inner = createSiblingMap<unknown>(relRoot);
    relRoot.set(rel.id, inner);
    writeRelationFields(inner, rel);
  }

  const vRoot = viewsRoot(ydoc);
  for (const view of project.views) {
    const vm = createSiblingMap<unknown>(vRoot);
    vRoot.set(view.id, vm);
    vm.set(VIEW_KEY_NAME, view.name);
    const vnMap = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_NODES, vnMap);
    for (const vn of view.viewNodes) {
      const key = vn.elementId;
      const inner = createSiblingMap<unknown>(vnMap);
      vnMap.set(key, inner);
      writeViewNodeFields(inner, vn);
    }
    const veMap = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_EDGES, veMap);
    for (const ve of view.viewEdges) {
      const key = ve.relationId;
      const inner = createSiblingMap<unknown>(veMap);
      veMap.set(key, inner);
      writeViewEdgeFields(inner, ve);
    }
    if (view.compositeSymbols && view.compositeSymbols.length > 0) {
      vm.set(VIEW_KEY_COMPOSITES, JSON.stringify(view.compositeSymbols));
    } else {
      vm.delete(VIEW_KEY_COMPOSITES);
    }
    if (view.edgeRouting !== undefined) {
      vm.set(VIEW_KEY_EDGE_ROUTING, view.edgeRouting);
    } else {
      vm.delete(VIEW_KEY_EDGE_ROUTING);
    }
  }

  metaMap(ydoc).set('name', project.name);
  writeTimeLayersToYDoc(ydoc, project.timeLayers);
}

function writeElementFields(inner: YMap<unknown>, el: ArchElement): void {
  inner.set('type', el.type);
  inner.set('name', el.name);
  if (el.description !== undefined) inner.set('description', el.description);
  else inner.delete('description');
  if (el.documentation !== undefined) inner.set('documentation', el.documentation);
  else inner.delete('documentation');
  if (el.tags && el.tags.length > 0) {
    inner.set('tags', el.tags.join('\u001f'));
  } else {
    inner.delete('tags');
  }
  if (el.properties && Object.keys(el.properties).length > 0) {
    let p = inner.get('properties');
    if (!isYMapLike(p)) {
      p = createSiblingMap<string>(inner);
      inner.set('properties', p);
    }
    const pm = p as YMap<string>;
    const keys = new Set<string>();
    for (const [k, v] of Object.entries(el.properties)) {
      pm.set(k, v);
      keys.add(k);
    }
    pm.forEach((_v, k) => {
      if (!keys.has(k)) pm.delete(k);
    });
  } else {
    inner.delete('properties');
  }
}

function writeRelationFields(inner: YMap<unknown>, rel: ArchRelation): void {
  inner.set('type', rel.type);
  inner.set('source', rel.source);
  inner.set('target', rel.target);
  if (rel.label !== undefined) inner.set('label', rel.label);
  else inner.delete('label');
  if (rel.properties && Object.keys(rel.properties).length > 0) {
    let p = inner.get('properties');
    if (!isYMapLike(p)) {
      p = createSiblingMap<string>(inner);
      inner.set('properties', p);
    }
    const pm = p as YMap<string>;
    const keys = new Set<string>();
    for (const [k, v] of Object.entries(rel.properties)) {
      pm.set(k, v);
      keys.add(k);
    }
    pm.forEach((_v, k) => {
      if (!keys.has(k)) pm.delete(k);
    });
  } else {
    inner.delete('properties');
  }
}

function writeViewNodeFields(inner: YMap<unknown>, vn: ViewNode): void {
  inner.set('elementId', vn.elementId);
  inner.set('x', vn.x);
  inner.set('y', vn.y);
  if (vn.width !== undefined) inner.set('width', vn.width);
  else inner.delete('width');
  if (vn.height !== undefined) inner.set('height', vn.height);
  else inner.delete('height');
  if (vn.kind !== undefined) inner.set('kind', vn.kind);
  else inner.delete('kind');
  if (vn.fill !== undefined) inner.set('fill', vn.fill);
  else inner.delete('fill');
  if (vn.stroke !== undefined) inner.set('stroke', vn.stroke);
  else inner.delete('stroke');
  if (vn.icon !== undefined) {
    if (vn.icon === null) inner.set('icon', null);
    else inner.set('icon', vn.icon);
  } else inner.delete('icon');
  if (vn.sublabel !== undefined) inner.set('sublabel', vn.sublabel);
  else inner.delete('sublabel');
  if (vn.fontSize !== undefined) inner.set('fontSize', vn.fontSize);
  else inner.delete('fontSize');
  if (vn.id !== undefined) inner.set('localId', vn.id);
  else inner.delete('localId');
}

function writeViewEdgeFields(inner: YMap<unknown>, ve: ViewEdge): void {
  inner.set('relationId', ve.relationId);
  if (ve.source !== undefined) inner.set('source', ve.source);
  else inner.delete('source');
  if (ve.target !== undefined) inner.set('target', ve.target);
  else inner.delete('target');
  if (ve.label !== undefined) inner.set('label', ve.label);
  else inner.delete('label');
  if (ve.flow !== undefined) inner.set('flow', ve.flow);
  else inner.delete('flow');
  if (ve.dashed !== undefined) inner.set('dashed', ve.dashed);
  else inner.delete('dashed');
  if (ve.id !== undefined) inner.set('localId', ve.id);
  else inner.delete('localId');
  if (ve.sourceHandle !== undefined) inner.set('sourceHandle', ve.sourceHandle);
  else inner.delete('sourceHandle');
  if (ve.targetHandle !== undefined) inner.set('targetHandle', ve.targetHandle);
  else inner.delete('targetHandle');
  if (ve.routing !== undefined) inner.set('routing', ve.routing);
  else inner.delete('routing');
  if (ve.routingMode !== undefined) inner.set('routingMode', ve.routingMode);
  else inner.delete('routingMode');
  if (ve.waypoints && ve.waypoints.length > 0) {
    inner.set('waypointsJson', JSON.stringify(ve.waypoints));
  } else inner.delete('waypointsJson');
  if (ve.routeAnchors !== undefined) {
    inner.set('routeAnchorsJson', JSON.stringify(ve.routeAnchors));
  } else inner.delete('routeAnchorsJson');
}

function readElementFromY(id: string, inner: YMap<unknown>): ArchElement {
  const type = inner.get('type');
  const name = String(inner.get('name') ?? id);
  const el: ArchElement = {
    id,
    type: type as ArchElement['type'],
    name,
  };
  const desc = inner.get('description');
  if (desc !== undefined && String(desc).length > 0) el.description = String(desc);
  const doc = inner.get('documentation');
  if (typeof doc === 'string' && doc.length > 0) el.documentation = doc;
  const tagsRaw = inner.get('tags');
  if (typeof tagsRaw === 'string' && tagsRaw.length > 0) {
    el.tags = tagsRaw.split('\u001f').filter((t) => t.length > 0);
  }
  const propsMap = inner.get('properties');
  if (isYMapLike(propsMap)) {
    const properties: Record<string, string> = {};
    propsMap.forEach((v, k) => {
      properties[k] = String(v);
    });
    if (Object.keys(properties).length > 0) el.properties = properties;
  }
  return el;
}

function readRelationFromY(id: string, inner: YMap<unknown>): ArchRelation {
  const type = inner.get('type');
  const source = String(inner.get('source') ?? '');
  const target = String(inner.get('target') ?? '');
  const rel: ArchRelation = {
    id,
    type: type as ArchRelation['type'],
    source,
    target,
  };
  const label = inner.get('label');
  if (label !== undefined && String(label).length > 0) rel.label = String(label);
  const propsMap = inner.get('properties');
  if (isYMapLike(propsMap)) {
    const properties: Record<string, string> = {};
    propsMap.forEach((v, k) => {
      properties[k] = String(v);
    });
    if (Object.keys(properties).length > 0) rel.properties = properties;
  }
  return rel;
}

function readViewNodeFromY(inner: YMap<unknown>): ViewNode {
  const elementId = String(inner.get('elementId') ?? '');
  const x = Number(inner.get('x'));
  const y = Number(inner.get('y'));
  const vn: ViewNode = {
    elementId,
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
  };
  const w = inner.get('width');
  if (typeof w === 'number' && w > 0) vn.width = w;
  const h = inner.get('height');
  if (typeof h === 'number' && h > 0) vn.height = h;
  const kind = inner.get('kind');
  if (typeof kind === 'string') vn.kind = kind as ViewNode['kind'];
  const fill = inner.get('fill');
  if (typeof fill === 'string') vn.fill = fill;
  const stroke = inner.get('stroke');
  if (typeof stroke === 'string') vn.stroke = stroke;
  const iconRaw = inner.get('icon');
  if (iconRaw === null) vn.icon = null;
  else if (typeof iconRaw === 'string') vn.icon = iconRaw as ViewNode['icon'];
  const sublabel = inner.get('sublabel');
  if (typeof sublabel === 'string') vn.sublabel = sublabel;
  const fontSize = inner.get('fontSize');
  if (typeof fontSize === 'number' && fontSize > 0) vn.fontSize = fontSize;
  const localId = inner.get('localId');
  if (typeof localId === 'string' && localId.length > 0) vn.id = localId;
  return vn;
}

function readViewEdgeFromY(inner: YMap<unknown>): ViewEdge {
  const relationId = String(inner.get('relationId') ?? '');
  const ve: ViewEdge = { relationId };
  const src = inner.get('source');
  if (typeof src === 'string' && src.length > 0) ve.source = src;
  const tgt = inner.get('target');
  if (typeof tgt === 'string' && tgt.length > 0) ve.target = tgt;
  const label = inner.get('label');
  if (typeof label === 'string') ve.label = label;
  const flow = inner.get('flow');
  if (typeof flow === 'string') ve.flow = flow as ViewEdge['flow'];
  const dashed = inner.get('dashed');
  if (typeof dashed === 'boolean') ve.dashed = dashed;
  const localId = inner.get('localId');
  if (typeof localId === 'string' && localId.length > 0) ve.id = localId;
  const sh = inner.get('sourceHandle');
  if (typeof sh === 'string' && sh.length > 0) ve.sourceHandle = sh;
  const th = inner.get('targetHandle');
  if (typeof th === 'string' && th.length > 0) ve.targetHandle = th;
  const routing = inner.get('routing');
  if (routing === 'curved' || routing === 'orthogonal') ve.routing = routing;
  const mode = inner.get('routingMode');
  if (mode === 'auto' || mode === 'manual') ve.routingMode = mode;
  const wpRaw = inner.get('waypointsJson');
  if (typeof wpRaw === 'string' && wpRaw.length > 0) {
    try {
      const parsed: unknown = JSON.parse(wpRaw);
      if (Array.isArray(parsed)) {
        const pts = parsed.filter(
          (p): p is { x: number; y: number } =>
            p !== null &&
            typeof p === 'object' &&
            typeof (p as { x?: unknown }).x === 'number' &&
            typeof (p as { y?: unknown }).y === 'number',
        );
        if (pts.length > 0) ve.waypoints = pts;
      }
    } catch {
      /* ignore corrupt waypoints */
    }
  }
  const anRaw = inner.get('routeAnchorsJson');
  if (typeof anRaw === 'string' && anRaw.length > 0) {
    try {
      const parsed: unknown = JSON.parse(anRaw);
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as { sx?: unknown }).sx === 'number' &&
        typeof (parsed as { sy?: unknown }).sy === 'number' &&
        typeof (parsed as { tx?: unknown }).tx === 'number' &&
        typeof (parsed as { ty?: unknown }).ty === 'number'
      ) {
        const a = parsed as { sx: number; sy: number; tx: number; ty: number };
        ve.routeAnchors = { sx: a.sx, sy: a.sy, tx: a.tx, ty: a.ty };
      }
    } catch {
      /* ignore */
    }
  }
  return ve;
}

function relationByIdInProject(
  relationId: string,
  relations: ArchRelation[],
  timeLayers: ArchTimeLayer[] | undefined,
): ArchRelation | undefined {
  const base = relations.find((r) => r.id === relationId);
  if (base) return base;
  for (const layer of timeLayers ?? []) {
    for (const d of layer.relationDeltas) {
      if (d.op === 'add' && d.relation.id === relationId) return d.relation;
    }
  }
  return undefined;
}

/** Endpoint ids accepted by arch-project viewEdge validation for one view. */
function viewEndpointRefs(view: ArchView, timeLayers: ArchTimeLayer[] | undefined): Set<string> {
  const composites = view.compositeSymbols ?? [];
  const refs = new Set<string>();
  const claimedMember = new Map<string, string>();
  for (const cs of composites) {
    for (const mid of cs.memberElementIds) claimedMember.set(mid, cs.id);
  }
  for (const vn of view.viewNodes) {
    const vnId = vn.id ?? vn.elementId;
    refs.add(vnId);
    refs.add(vn.elementId);
  }
  for (const mid of claimedMember.keys()) refs.add(mid);
  for (const cs of composites) {
    refs.add(`composite:${view.id}:${cs.id}`);
    if ((cs.layoutMode ?? 'bundle') === 'frame') {
      refs.add(`groupframe:${view.id}:${cs.id}`);
    }
  }
  for (const layer of timeLayers ?? []) {
    const patch = layer.viewPatches?.[view.id];
    for (const row of patch?.viewNodePatches ?? []) {
      refs.add(row.elementId);
    }
  }
  return refs;
}

function viewEdgeHasValidEndpoints(
  ve: ViewEdge,
  refs: Set<string>,
  relations: ArchRelation[],
  timeLayers: ArchTimeLayer[] | undefined,
): boolean {
  const relation = relationByIdInProject(ve.relationId, relations, timeLayers);
  const sourceVnId = ve.source ?? relation?.source;
  const targetVnId = ve.target ?? relation?.target;
  if (sourceVnId !== undefined && !refs.has(sourceVnId)) return false;
  if (targetVnId !== undefined && !refs.has(targetVnId)) return false;
  return true;
}

export function archProjectFromYDoc(ydoc: YDoc): ArchProject {
  const elements: ArchElement[] = [];
  elementsMap(ydoc).forEach((val, id) => {
    if (isYMapLike(val)) elements.push(readElementFromY(id, val as YMap<unknown>));
  });
  const relations: ArchRelation[] = [];
  relationsMap(ydoc).forEach((val, id) => {
    if (isYMapLike(val)) relations.push(readRelationFromY(id, val as YMap<unknown>));
  });
  const views: ArchView[] = [];
  viewsRoot(ydoc).forEach((val, viewId) => {
    if (!isYMapLike(val)) return;
    const vm = val as YMap<unknown>;
    const viewName = String(vm.get(VIEW_KEY_NAME) ?? viewId);
    const viewNodes: ViewNode[] = [];
    const vnRoot = vm.get(VIEW_KEY_NODES);
    if (isYMapLike(vnRoot)) {
      vnRoot.forEach((inner) => {
        if (isYMapLike(inner)) viewNodes.push(readViewNodeFromY(inner as YMap<unknown>));
      });
    }
    const viewEdges: ViewEdge[] = [];
    const veRoot = vm.get(VIEW_KEY_EDGES);
    if (isYMapLike(veRoot)) {
      veRoot.forEach((inner) => {
        if (isYMapLike(inner)) viewEdges.push(readViewEdgeFromY(inner as YMap<unknown>));
      });
    }
    const compositeSymbols = readCompositesFromView(vm);
    const view: ArchView = {
      id: viewId,
      name: viewName,
      viewNodes,
      viewEdges,
    };
    if (compositeSymbols.length > 0) view.compositeSymbols = compositeSymbols;
    const routing = vm.get(VIEW_KEY_EDGE_ROUTING);
    if (routing === 'curved' || routing === 'orthogonal') view.edgeRouting = routing;
    views.push(view);
  });

  const tl = readTimeLayersFromYDoc(ydoc);
  const knownRelationIds = new Set(relations.map((r) => r.id));
  for (const layer of tl ?? []) {
    for (const d of layer.relationDeltas) {
      if (d.op === 'add') knownRelationIds.add(d.relation.id);
    }
  }

  // Self-heal: drop viewEdges whose relation is gone from baseline and all slices
  // (e.g. route patch wrote a viewEdge, then the slice-only relation was removed).
  const orphanKeys: { viewId: string; relationId: string }[] = [];
  for (const v of views) {
    const kept: ViewEdge[] = [];
    for (const ve of v.viewEdges) {
      if (knownRelationIds.has(ve.relationId)) kept.push(ve);
      else orphanKeys.push({ viewId: v.id, relationId: ve.relationId });
    }
    v.viewEdges = kept;
  }
  if (orphanKeys.length > 0) {
    ydoc.transact(() => {
      for (const { viewId, relationId } of orphanKeys) {
        const vm = viewsRoot(ydoc).get(viewId);
        if (!isYMapLike(vm)) continue;
        const veRoot = vm.get(VIEW_KEY_EDGES);
        if (isYMapLike(veRoot)) veRoot.delete(relationId);
      }
    });
  }

  // Self-heal: drop viewEdges whose endpoints are not on the canvas (deleted slice nodes, etc.).
  const badEndpointKeys: { viewId: string; relationId: string }[] = [];
  for (const v of views) {
    const refs = viewEndpointRefs(v, tl);
    const kept: ViewEdge[] = [];
    for (const ve of v.viewEdges) {
      if (viewEdgeHasValidEndpoints(ve, refs, relations, tl)) kept.push(ve);
      else badEndpointKeys.push({ viewId: v.id, relationId: ve.relationId });
    }
    v.viewEdges = kept;
  }
  if (badEndpointKeys.length > 0) {
    ydoc.transact(() => {
      for (const { viewId, relationId } of badEndpointKeys) {
        const vm = viewsRoot(ydoc).get(viewId);
        if (!isYMapLike(vm)) continue;
        const veRoot = vm.get(VIEW_KEY_EDGES);
        if (isYMapLike(veRoot)) veRoot.delete(relationId);
      }
    });
  }

  const raw = {
    version: 2 as const,
    name: projectNameFromMeta(ydoc),
    elements,
    relations,
    views: views.length > 0 ? views : [{ id: DEFAULT_VIEW_ID, name: 'Default View', viewNodes: [], viewEdges: [] }],
    ...(tl && tl.length > 0 ? { timeLayers: tl } : {}),
  };
  return parseArchProjectValue(raw);
}

/**
 * Merge `compositeSymbols` from a parsed on-disk project into the live Y.Doc (by view id).
 * Existing composites in Yjs are kept; symbols present only on disk are added (e.g. after restart before LevelDB catches up).
 */
export function mergeCompositesFromArchProject(ydoc: YDoc, source: ArchProject): void {
  upgradeWireToV2(ydoc);
  let anyChanged = false;
  ydoc.transact(() => {
    for (const sv of source.views) {
      if (!sv.compositeSymbols?.length) continue;
      const vm = viewsRoot(ydoc).get(sv.id);
      if (!isYMapLike(vm)) continue;
      const current = readCompositesFromView(vm);
      const byId = new Map(current.map((c) => [c.id, c]));
      let viewChanged = false;
      for (const dc of sv.compositeSymbols) {
        if (!byId.has(dc.id)) {
          byId.set(dc.id, dc);
          viewChanged = true;
        }
      }
      if (viewChanged) {
        writeCompositesToView(vm, [...byId.values()]);
        anyChanged = true;
      }
    }
  });
  if (anyChanged) archProjectFromYDoc(ydoc);
}

function writeNodeFields(inner: YMap<unknown>, node: DiagramNode): void {
  inner.set('type', node.type);
  const archType = node.type;
  inner.set('archType', archType);
  inner.set('title', node.title);
  inner.set('subtitle', node.subtitle);
  inner.set('x', node.x);
  inner.set('y', node.y);
  if (node.kind !== undefined) inner.set('kind', node.kind);
  else inner.delete('kind');
  if (node.properties && Object.keys(node.properties).length > 0) {
    let p = inner.get('properties');
    if (!isYMapLike(p)) {
      p = createSiblingMap<string>(inner);
      inner.set('properties', p);
    }
    const pm = p as YMap<string>;
    const keys = new Set<string>();
    for (const [k, v] of Object.entries(node.properties)) {
      pm.set(k, v);
      keys.add(k);
    }
    pm.forEach((_v, k) => {
      if (!keys.has(k)) pm.delete(k);
    });
  } else {
    inner.delete('properties');
  }
}

function readNodeFromY(id: string, inner: YMap<unknown>): DiagramNode {
  const archRaw = inner.get('archType');
  const typeRaw = inner.get('type');
  const type = (typeof archRaw === 'string' && archRaw.length > 0 ? archRaw : typeRaw) as DiagramNode['type'];
  const title = String(inner.get('title') ?? '');
  const subtitle = String(inner.get('subtitle') ?? '');
  const x = Number(inner.get('x'));
  const y = Number(inner.get('y'));
  const propsMap = inner.get('properties');
  let properties: Record<string, string> | undefined;
  if (isYMapLike(propsMap)) {
    properties = {};
    propsMap.forEach((v, k) => {
      properties![k] = String(v);
    });
  }
  const kindRaw = inner.get('kind');
  const base: DiagramNode = {
    id,
    type,
    title,
    subtitle,
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
  };
  if (typeof kindRaw === 'string' && kindRaw.length > 0) {
    return { ...base, kind: kindRaw as DiagramNode['kind'], ...(properties && Object.keys(properties).length > 0 ? { properties } : {}) };
  }
  if (properties && Object.keys(properties).length > 0) {
    return { ...base, properties };
  }
  return base;
}

function readEdgeFromY(id: string, inner: YMap<unknown>): DiagramEdge {
  const source = String(inner.get('source') ?? '');
  const target = String(inner.get('target') ?? '');
  const label = String(inner.get('label') ?? '');
  const propsMap = inner.get('properties');
  let properties: Record<string, string> | undefined;
  if (isYMapLike(propsMap)) {
    properties = {};
    propsMap.forEach((v, k) => {
      properties![k] = String(v);
    });
  }
  const rt = inner.get('relationType');
  const flow = inner.get('flow');
  const base: DiagramEdge = { id, source, target, label };
  if (properties && Object.keys(properties).length > 0) base.properties = properties;
  if (typeof rt === 'string' && rt.length > 0) base.relationType = rt as DiagramEdge['relationType'];
  if (typeof flow === 'string' && flow.length > 0) base.flow = flow as DiagramEdge['flow'];
  return base;
}

function writeEdgeFields(inner: YMap<unknown>, edge: DiagramEdge): void {
  inner.set('source', edge.source);
  inner.set('target', edge.target);
  inner.set('label', edge.label);
  if (edge.relationType !== undefined) inner.set('relationType', edge.relationType);
  else inner.delete('relationType');
  if (edge.flow !== undefined) inner.set('flow', edge.flow);
  else inner.delete('flow');
  if (edge.properties && Object.keys(edge.properties).length > 0) {
    let p = inner.get('properties');
    if (!isYMapLike(p)) {
      p = createSiblingMap<string>(inner);
      inner.set('properties', p);
    }
    const pm = p as YMap<string>;
    const keys = new Set<string>();
    for (const [k, v] of Object.entries(edge.properties)) {
      pm.set(k, v);
      keys.add(k);
    }
    pm.forEach((_v, k) => {
      if (!keys.has(k)) pm.delete(k);
    });
  } else {
    inner.delete('properties');
  }
}

function viewMapFor(ydoc: YDoc, viewId: string): YMap<unknown> {
  const root = viewsRoot(ydoc);
  let vm = root.get(viewId);
  if (!isYMapLike(vm)) {
    vm = createSiblingMap<unknown>(root);
    root.set(viewId, vm);
    vm.set(VIEW_KEY_NAME, viewId === DEFAULT_VIEW_ID ? 'Default View' : viewId);
    const vn = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_NODES, vn);
    const ve = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_EDGES, ve);
  }
  return vm as YMap<unknown>;
}

function viewNodesMapFor(ydoc: YDoc, viewId: string): YMap<YMap<unknown>> {
  const vm = viewMapFor(ydoc, viewId);
  let vn = vm.get(VIEW_KEY_NODES);
  if (!isYMapLike(vn)) {
    vn = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_NODES, vn);
  }
  return vn as YMap<YMap<unknown>>;
}

/** View-node Y.Map is keyed by `elementId`; diagram `node.id` may be a separate local vn id. */
function viewNodeInnerByDiagramOrElementId(
  vnRoot: YMap<YMap<unknown>>,
  diagramOrElementId: string,
): YMap<unknown> | null {
  const direct = vnRoot.get(diagramOrElementId);
  if (isYMapLike(direct)) return direct;
  let found: YMap<unknown> | null = null;
  vnRoot.forEach((val, key) => {
    if (found || !isYMapLike(val)) return;
    const el = val.get('elementId');
    if (el === diagramOrElementId || key === diagramOrElementId) found = val;
  });
  return found;
}

function viewEdgesMapFor(ydoc: YDoc, viewId: string): YMap<YMap<unknown>> {
  const vm = viewMapFor(ydoc, viewId);
  let ve = vm.get(VIEW_KEY_EDGES);
  if (!isYMapLike(ve)) {
    ve = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_EDGES, ve);
  }
  return ve as YMap<YMap<unknown>>;
}

function diagramNodeToElement(node: DiagramNode): ArchElement {
  const el: ArchElement = {
    id: node.id,
    type: node.type,
    name: node.title.length > 0 ? node.title : node.id,
  };
  if (node.subtitle && node.subtitle.length > 0) el.description = node.subtitle;
  if (node.properties && Object.keys(node.properties).length > 0) el.properties = { ...node.properties };
  return el;
}

function diagramEdgeToRelation(edge: DiagramEdge): ArchRelation {
  const rel: ArchRelation = {
    id: edge.id,
    type: edge.relationType ?? 'SERVING',
    source: edge.source,
    target: edge.target,
  };
  if (edge.label && edge.label.length > 0) rel.label = edge.label;
  if (edge.properties && Object.keys(edge.properties).length > 0) rel.properties = { ...edge.properties };
  return rel;
}

/**
 * Build a validated DiagramSpec from the Y.Map tree (insertion order preserved
 * for nodes — matches z-order / hit-testing semantics of the array editor).
 */
function diagramWireV2Payload(ydoc: YDoc): {
  spec: DiagramSpec;
  ghostUnderlay: DiagramSpec | null;
  positionGhosts: DiagramNode[];
} {
  const project = archProjectFromYDoc(ydoc);
  const view = activeViewId(ydoc);
  const rawActive = metaMap(ydoc).get('activeTimeLayerId');
  const activeTl =
    typeof rawActive === 'string' && rawActive.length > 0 ? rawActive : 'base';
  const skip = new Set<string>();
  for (const tl of project.timeLayers ?? []) {
    if (tl.visible === false) skip.add(tl.id);
  }
  const skipOpt = { skipLayerIds: skip };
  let spec: DiagramSpec;
  if (activeTl !== 'base' && project.timeLayers && project.timeLayers.length > 0) {
    try {
      spec = resolveRenderModelWithTimeLayers(project, view, activeTl, skipOpt);
    } catch {
      spec = resolveRenderModel(
        project,
        view,
        project.timeLayers?.length ? { activeTimeLayerId: 'base' } : undefined,
      );
    }
  } else {
    spec = resolveRenderModel(
      project,
      view,
      project.timeLayers?.length ? { activeTimeLayerId: 'base' } : undefined,
    );
  }
  const compare = getCompareMode(ydoc);
  let ghostUnderlay: DiagramSpec | null = null;
  if (activeTl !== 'base' && compare !== 'none') {
    ghostUnderlay = computeCompareGhostDiagramSpec(project, view, activeTl, compare, skipOpt);
  }
  const positionGhosts =
    activeTl !== 'base' &&
    project.timeLayers &&
    project.timeLayers.length > 0 &&
    compare === 'none'
      ? computePositionGhostNodes(project, view, spec)
      : [];
  return { spec, ghostUnderlay, positionGhosts };
}

/** Main diagram plus optional compare underlay (base or previous slice), for canvas stacking. */
export function diagramRenderPayloadFromYDoc(ydoc: YDoc): {
  spec: DiagramSpec;
  ghostUnderlay: DiagramSpec | null;
  positionGhosts: DiagramNode[];
} {
  if (isWireV2(ydoc)) {
    return diagramWireV2Payload(ydoc);
  }
  return { spec: readFlatDiagramSpecFromYMaps(ydoc), ghostUnderlay: null, positionGhosts: [] };
}

export function diagramSpecFromYDoc(ydoc: YDoc): DiagramSpec {
  if (isWireV2(ydoc)) {
    return diagramWireV2Payload(ydoc).spec;
  }
  return readFlatDiagramSpecFromYMaps(ydoc);
}

/** Replace all shared content with a validated spec (clear + rewrite as v2 wire). */
export function replaceDiagramInYDoc(ydoc: YDoc, spec: DiagramSpec): void {
  const validated = revalidateSpec(spec);
  const project = diagramSpecToArchProject(validated, projectNameFromMeta(ydoc));
  ydoc.transact(() => {
    metaMap(ydoc).set('version', 2);
    metaMap(ydoc).set('activeViewId', DEFAULT_VIEW_ID);
    writeArchProjectToYDoc(ydoc, project);
  });
}

function writeNodeV2(ydoc: YDoc, node: DiagramNode): void {
  const elRoot = elementsMap(ydoc);
  let inner = elRoot.get(node.id);
  if (!isYMapLike(inner)) {
    inner = createSiblingMap<unknown>(elRoot);
    elRoot.set(node.id, inner);
  }
  writeElementFields(inner, diagramNodeToElement(node));

  const vnRoot = viewNodesMapFor(ydoc, activeViewId(ydoc));
  let vnInner = vnRoot.get(node.id);
  if (!isYMapLike(vnInner)) {
    vnInner = createSiblingMap<unknown>(vnRoot);
    vnRoot.set(node.id, vnInner);
  }
  vnInner.set('elementId', node.id);
  vnInner.set('x', node.x);
  vnInner.set('y', node.y);
  if (node.kind !== undefined) vnInner.set('kind', node.kind);
  else vnInner.delete('kind');
  if (node.bodyFill !== undefined) vnInner.set('fill', node.bodyFill);
  else vnInner.delete('fill');
  if (node.strokeColor !== undefined) vnInner.set('stroke', node.strokeColor);
  else vnInner.delete('stroke');
  if (node.fontSize !== undefined) vnInner.set('fontSize', node.fontSize);
  else vnInner.delete('fontSize');
  if (node.decorativeIcon !== undefined) {
    if (node.decorativeIcon === null) vnInner.set('icon', null);
    else vnInner.set('icon', node.decorativeIcon);
  } else vnInner.delete('icon');
  vnInner.delete('localId');
}

function writeEdgeV2(ydoc: YDoc, edge: DiagramEdge): void {
  const relRoot = relationsMap(ydoc);
  let inner = relRoot.get(edge.id);
  if (!isYMapLike(inner)) {
    inner = createSiblingMap<unknown>(relRoot);
    relRoot.set(edge.id, inner);
  }
  writeRelationFields(inner, diagramEdgeToRelation(edge));

  const veRoot = viewEdgesMapFor(ydoc, activeViewId(ydoc));
  let veInner = veRoot.get(edge.id);
  if (!isYMapLike(veInner)) {
    veInner = createSiblingMap<unknown>(veRoot);
    veRoot.set(edge.id, veInner);
  }
  veInner.set('relationId', edge.id);
  if (edge.flow !== undefined) veInner.set('flow', edge.flow);
  else veInner.delete('flow');
  if (edge.sourceHandle !== undefined) veInner.set('sourceHandle', edge.sourceHandle);
  else veInner.delete('sourceHandle');
  if (edge.targetHandle !== undefined) veInner.set('targetHandle', edge.targetHandle);
  else veInner.delete('targetHandle');
  if (edge.routing !== undefined) veInner.set('routing', edge.routing);
  if (edge.routingMode !== undefined) veInner.set('routingMode', edge.routingMode);
  else veInner.delete('routingMode');
  if (edge.waypoints && edge.waypoints.length > 0) {
    veInner.set('waypointsJson', JSON.stringify(edge.waypoints));
  } else veInner.delete('waypointsJson');
  if (edge.routeAnchors !== undefined) {
    veInner.set('routeAnchorsJson', JSON.stringify(edge.routeAnchors));
  } else veInner.delete('routeAnchorsJson');
  // Do not clear source/target/label/localId: diagramSpecFromYDoc flattens
  // view-edge overrides into DiagramEdge; deleting here would wipe per-view data.
}

/**
 * Write semantic element fields (`name`, `type`, `description`, `tags`,
 * `properties`) for `element.id`. Creates the element if missing. Used by
 * the edit popup so view-side data (positions, drag updates from peers) is
 * never clobbered. Always lands on wire v2.
 */
export function yWriteElement(ydoc: YDoc, element: ArchElement): void {
  upgradeWireToV2(ydoc);
  ydoc.transact(() => {
    const root = elementsMap(ydoc);
    let inner = root.get(element.id);
    if (!isYMapLike(inner)) {
      inner = createSiblingMap<unknown>(root);
      root.set(element.id, inner);
    }
    writeElementFields(inner, element);
  });
}

/**
 * Write view-side node fields (`x`, `y`, `kind`, optional visual overrides)
 * for `viewNode.elementId` in `viewId` (defaults to the active view).
 * Creates the view-node entry if missing.
 */
export function yWriteViewNode(ydoc: YDoc, viewNode: ViewNode, viewId?: string): void {
  upgradeWireToV2(ydoc);
  const targetView = viewId ?? activeViewId(ydoc);
  ydoc.transact(() => {
    const vnRoot = viewNodesMapFor(ydoc, targetView);
    let inner = vnRoot.get(viewNode.elementId);
    if (!isYMapLike(inner)) {
      inner = createSiblingMap<unknown>(vnRoot);
      vnRoot.set(viewNode.elementId, inner);
    }
    writeViewNodeFields(inner, viewNode);
  });
}

/** Base wire: set `width` / `height` (and optional `x` / `y`) on an existing view node. */
export function yPatchViewNodeDimensions(
  ydoc: YDoc,
  viewId: string,
  elementId: string,
  width: number,
  height: number,
  origin?: { x: number; y: number },
): void {
  upgradeWireToV2(ydoc);
  const vnRoot = viewNodesMapFor(ydoc, viewId);
  const inner = viewNodeInnerByDiagramOrElementId(vnRoot, elementId);
  if (!isYMapLike(inner)) return;
  ydoc.transact(() => {
    if (origin) {
      inner.set('x', origin.x);
      inner.set('y', origin.y);
    }
    inner.set('width', width);
    inner.set('height', height);
  });
}

/**
 * Remove a view-node from `viewId` (defaults to the active view) along with
 * any view-edges in the same view that reference the element as source or
 * target. The underlying `ArchElement`, project-level relations, and other
 * views' view-nodes/view-edges are left intact — this is the surgical "remove
 * from this view only" path used by canvas Delete and the edit popup.
 */
export function yDeleteViewNode(ydoc: YDoc, elementId: string, viewId?: string): void {
  upgradeWireToV2(ydoc);
  const targetView = viewId ?? activeViewId(ydoc);
  ydoc.transact(() => {
    const vnRoot = viewNodesMapFor(ydoc, targetView);
    vnRoot.delete(elementId);
    const veRoot = viewEdgesMapFor(ydoc, targetView);
    const relRoot = relationsMap(ydoc);
    const toDrop: string[] = [];
    veRoot.forEach((_inner, relationId) => {
      const rel = relRoot.get(relationId);
      if (!isYMapLike(rel)) return;
      const s = rel.get('source');
      const t = rel.get('target');
      if (s === elementId || t === elementId) toDrop.push(relationId);
    });
    for (const rid of toDrop) veRoot.delete(rid);
  });
}

/**
 * Remove a view-edge from `viewId` (defaults to the active view). The
 * underlying `ArchRelation` and other views' view-edges are left intact.
 */
export function yDeleteViewEdge(ydoc: YDoc, relationId: string, viewId?: string): void {
  upgradeWireToV2(ydoc);
  const targetView = viewId ?? activeViewId(ydoc);
  ydoc.transact(() => {
    viewEdgesMapFor(ydoc, targetView).delete(relationId);
  });
}

/** Drop viewEdge rows for `relationId` from every view (used when a slice-only relation is removed). */
export function yDeleteViewEdgesAcrossViews(ydoc: YDoc, relationId: string): void {
  upgradeWireToV2(ydoc);
  ydoc.transact(() => {
    viewsRoot(ydoc).forEach((vm) => {
      if (!isYMapLike(vm)) return;
      const veRoot = vm.get(VIEW_KEY_EDGES);
      if (isYMapLike(veRoot)) veRoot.delete(relationId);
    });
  });
}

/**
 * Remove every view-node and view-edge from `viewId` (defaults to the active
 * view), leaving the underlying elements/relations and other views intact.
 * Used by the toolbar CLEAR button.
 */
export function clearActiveView(ydoc: YDoc, viewId?: string): void {
  upgradeWireToV2(ydoc);
  const targetView = viewId ?? activeViewId(ydoc);
  ydoc.transact(() => {
    const vnRoot = viewNodesMapFor(ydoc, targetView);
    const veRoot = viewEdgesMapFor(ydoc, targetView);
    const nodeKeys: string[] = [];
    vnRoot.forEach((_v, k) => nodeKeys.push(k));
    for (const k of nodeKeys) vnRoot.delete(k);
    const edgeKeys: string[] = [];
    veRoot.forEach((_v, k) => edgeKeys.push(k));
    for (const k of edgeKeys) veRoot.delete(k);
  });
}

export function yWriteNode(ydoc: YDoc, node: DiagramNode): void {
  ydoc.transact(() => {
    if (isWireV2(ydoc)) {
      writeNodeV2(ydoc, node);
      return;
    }
    const root = nodesMap(ydoc);
    let inner = root.get(node.id);
    if (!isYMapLike(inner)) {
      inner = createSiblingMap<unknown>(root);
      root.set(node.id, inner);
    }
    writeNodeFields(inner, node);
  });
}

export function yDeleteNode(ydoc: YDoc, nodeId: string): void {
  ydoc.transact(() => {
    if (isWireV2(ydoc)) {
      elementsMap(ydoc).delete(nodeId);
      viewsRoot(ydoc).forEach((vm) => {
        if (!isYMapLike(vm)) return;
        const vnRoot = vm.get(VIEW_KEY_NODES);
        if (isYMapLike(vnRoot)) vnRoot.delete(nodeId);
      });
      const relIds: string[] = [];
      relationsMap(ydoc).forEach((inner, rid) => {
        if (!isYMapLike(inner)) return;
        const s = inner.get('source');
        const t = inner.get('target');
        if (s === nodeId || t === nodeId) relIds.push(rid);
      });
      for (const rid of relIds) {
        relationsMap(ydoc).delete(rid);
        viewsRoot(ydoc).forEach((vm) => {
          if (!isYMapLike(vm)) return;
          const veRoot = vm.get(VIEW_KEY_EDGES);
          if (isYMapLike(veRoot)) veRoot.delete(rid);
        });
      }
      return;
    }
    const roots = nodesMap(ydoc);
    const eroot = edgesMap(ydoc);
    roots.delete(nodeId);
    const toDel: string[] = [];
    eroot.forEach((inner, eid) => {
      if (!isYMapLike(inner)) return;
      const s = inner.get('source');
      const t = inner.get('target');
      if (s === nodeId || t === nodeId) toDel.push(eid);
    });
    for (const id of toDel) eroot.delete(id);
  });
}

export function yWriteEdge(ydoc: YDoc, edge: DiagramEdge): void {
  ydoc.transact(() => {
    if (isWireV2(ydoc)) {
      writeEdgeV2(ydoc, edge);
      return;
    }
    const root = edgesMap(ydoc);
    let inner = root.get(edge.id);
    if (!isYMapLike(inner)) {
      inner = createSiblingMap<unknown>(root);
      root.set(edge.id, inner);
    }
    writeEdgeFields(inner, edge);
  });
}

export type ViewEdgeRoutePatch = {
  sourceHandle?: string | null;
  targetHandle?: string | null;
  routing?: DiagramEdge['routing'] | null;
  routingMode?: DiagramEdge['routingMode'] | null;
  waypoints?: DiagramEdge['waypoints'] | null;
  routeAnchors?: DiagramEdge['routeAnchors'] | null;
  flow?: DiagramEdge['flow'] | null;
};

/** Patch view-edge layout fields (handles, manual route) on the active view. */
export function yPatchViewEdgeRoute(
  ydoc: YDoc,
  relationId: string,
  patch: ViewEdgeRoutePatch,
  viewId?: string,
): void {
  upgradeWireToV2(ydoc);
  const targetView = viewId ?? activeViewId(ydoc);
  ydoc.transact(() => {
    const veRoot = viewEdgesMapFor(ydoc, targetView);
    let inner = veRoot.get(relationId);
    if (!isYMapLike(inner)) {
      inner = createSiblingMap<unknown>(veRoot);
      veRoot.set(relationId, inner);
      inner.set('relationId', relationId);
    }
    if (patch.sourceHandle === null) inner.delete('sourceHandle');
    else if (patch.sourceHandle !== undefined) inner.set('sourceHandle', patch.sourceHandle);
    if (patch.targetHandle === null) inner.delete('targetHandle');
    else if (patch.targetHandle !== undefined) inner.set('targetHandle', patch.targetHandle);
    if (patch.routing === null) inner.delete('routing');
    else if (patch.routing !== undefined) inner.set('routing', patch.routing);
    if (patch.routingMode === null) inner.delete('routingMode');
    else if (patch.routingMode !== undefined) inner.set('routingMode', patch.routingMode);
    if (patch.waypoints === null || (patch.waypoints && patch.waypoints.length === 0)) {
      inner.delete('waypointsJson');
    } else if (patch.waypoints !== undefined) {
      inner.set('waypointsJson', JSON.stringify(patch.waypoints));
    }
    if (patch.routeAnchors === null) inner.delete('routeAnchorsJson');
    else if (patch.routeAnchors !== undefined) {
      inner.set('routeAnchorsJson', JSON.stringify(patch.routeAnchors));
    }
    if (patch.flow === null) inner.delete('flow');
    else if (patch.flow !== undefined) inner.set('flow', patch.flow);
  });
}

export function yDeleteEdge(ydoc: YDoc, edgeId: string): void {
  ydoc.transact(() => {
    if (isWireV2(ydoc)) {
      relationsMap(ydoc).delete(edgeId);
      viewsRoot(ydoc).forEach((vm) => {
        if (!isYMapLike(vm)) return;
        const veRoot = vm.get(VIEW_KEY_EDGES);
        if (isYMapLike(veRoot)) veRoot.delete(edgeId);
      });
      return;
    }
    edgesMap(ydoc).delete(edgeId);
  });
}

export type RelationPatch = {
  type?: ArchRelation['type'];
  label?: string | null;
  properties?: Record<string, string> | null;
};

/** Patch semantic fields of a baseline relation in the Y.Doc relations map. */
export function yPatchRelation(ydoc: YDoc, relationId: string, patch: RelationPatch): void {
  upgradeWireToV2(ydoc);
  ydoc.transact(() => {
    const root = relationsMap(ydoc);
    const inner = root.get(relationId);
    if (!isYMapLike(inner)) {
      throw new Error(`Relation not found: ${relationId}`);
    }
    const current = readRelationFromY(relationId, inner as YMap<unknown>);
    const next: ArchRelation = {
      id: current.id,
      type: patch.type ?? current.type,
      source: current.source,
      target: current.target,
    };
    if (patch.label === null) {
      // omit label
    } else if (patch.label !== undefined) {
      if (patch.label.trim().length > 0) next.label = patch.label.trim();
    } else if (current.label !== undefined) {
      next.label = current.label;
    }
    if (patch.properties === null) {
      // omit properties
    } else if (patch.properties !== undefined) {
      if (Object.keys(patch.properties).length > 0) next.properties = { ...patch.properties };
    } else if (current.properties) {
      next.properties = { ...current.properties };
    }
    writeRelationFields(inner as YMap<unknown>, next);
  });
}

/**
 * Rewrite the `{ op: 'add', relation }` payload for a relation introduced in this
 * time layer. Throws if the relation was not added in the layer.
 */
export function patchRelationAddInTimeLayer(
  ydoc: YDoc,
  layerId: string,
  relationId: string,
  patch: RelationPatch,
): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const dIdx = layer.relationDeltas.findIndex(
    (d) => d.op === 'add' && d.relation.id === relationId,
  );
  if (dIdx < 0) {
    throw new Error(
      'Only relations created in this time layer can be patched; inherited baseline relations are read-only',
    );
  }
  const prev = layer.relationDeltas[dIdx]!;
  if (prev.op !== 'add') throw new Error('Expected relation add delta');
  const current = prev.relation;
  const next: ArchRelation = {
    id: current.id,
    type: patch.type ?? current.type,
    source: current.source,
    target: current.target,
  };
  if (patch.label === null) {
    // omit
  } else if (patch.label !== undefined) {
    if (patch.label.trim().length > 0) next.label = patch.label.trim();
  } else if (current.label !== undefined) {
    next.label = current.label;
  }
  if (patch.properties === null) {
    // omit
  } else if (patch.properties !== undefined) {
    if (Object.keys(patch.properties).length > 0) next.properties = { ...patch.properties };
  } else if (current.properties) {
    next.properties = { ...current.properties };
  }
  const deltas = layer.relationDeltas.map((d, i) =>
    i === dIdx ? ({ op: 'add' as const, relation: next } satisfies TimeLayerRelationDelta) : d,
  );
  layers[idx] = { ...layer, relationDeltas: deltas };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

/** True when `relationId` was introduced via `{ op: 'add' }` in this time layer. */
export function isSliceOnlyRelation(ydoc: YDoc, layerId: string, relationId: string): boolean {
  const layers = readTimeLayersFromYDoc(ydoc) ?? [];
  const layer = layers.find((l) => l.id === layerId);
  if (!layer) return false;
  return layer.relationDeltas.some((d) => d.op === 'add' && d.relation.id === relationId);
}

function descendantCompositeIds(list: ViewCompositeSymbol[], rootId: string): Set<string> {
  const byId = new Map(list.map((c) => [c.id, c]));
  const out = new Set<string>();
  const stack = [...(byId.get(rootId)?.memberCompositeIds ?? [])];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    const child = byId.get(id);
    if (child) stack.push(...(child.memberCompositeIds ?? []));
  }
  return out;
}

function compositeHasMembers(cs: ViewCompositeSymbol): boolean {
  return cs.memberElementIds.length + (cs.memberCompositeIds?.length ?? 0) > 0;
}

function translateFrameSubtreeInList(
  list: ViewCompositeSymbol[],
  compositeId: string,
  dx: number,
  dy: number,
  vnRoot: YMap<YMap<unknown>> | null,
): ViewCompositeSymbol[] {
  const byId = new Map(list.map((c) => [c.id, c]));
  const root = byId.get(compositeId);
  if (!root || (root.layoutMode ?? 'bundle') !== 'frame') return list;

  const visit = (id: string): void => {
    const c = byId.get(id);
    if (!c) return;
    byId.set(id, { ...c, x: c.x + dx, y: c.y + dy });
    if (vnRoot) {
      for (const mid of c.memberElementIds) {
        const inner = viewNodeInnerByDiagramOrElementId(vnRoot, mid);
        if (isYMapLike(inner)) {
          inner.set('x', Number(inner.get('x')) + dx);
          inner.set('y', Number(inner.get('y')) + dy);
        }
      }
    }
    for (const cid of c.memberCompositeIds ?? []) visit(cid);
  };
  visit(compositeId);
  return list.map((c) => byId.get(c.id)!);
}

function applySyntheticCompositeMove(
  ydoc: YDoc,
  parsed: { mode: 'bundle' | 'frame'; viewId: string; compositeId: string },
  x: number,
  y: number,
): void {
  const root = viewsRoot(ydoc);
  const vm = root.get(parsed.viewId);
  if (!isYMapLike(vm)) return;
  const list = readCompositesFromView(vm);
  const idx = list.findIndex((c) => c.id === parsed.compositeId);
  if (idx < 0) return;
  const prev = list[idx]!;
  const expectedMode = parsed.mode === 'frame' ? 'frame' : 'bundle';
  if ((prev.layoutMode ?? 'bundle') !== expectedMode) return;
  const dx = x - prev.x;
  const dy = y - prev.y;
  if (dx === 0 && dy === 0) return;
  let next = [...list];
  if (parsed.mode === 'frame') {
    const vnRoot = vm.get(VIEW_KEY_NODES);
    next = translateFrameSubtreeInList(
      next,
      parsed.compositeId,
      dx,
      dy,
      isYMapLike(vnRoot) ? (vnRoot as YMap<YMap<unknown>>) : null,
    );
  } else {
    next[idx] = { ...prev, x, y };
  }
  writeCompositesToView(vm, next);
}

/**
 * Move a `layoutMode: 'frame'` composite on a **time slice** without mutating Base `viewNodes`.
 * Updates composite x/y in the view JSON and records member translations as
 * {@link upsertViewNodePatchInTimeLayer} absolute positions (composed layout + delta).
 */
export function applyFrameCompositeMoveInTimeLayer(
  ydoc: YDoc,
  viewId: string,
  timeLayerId: string,
  parsed: { mode: 'bundle' | 'frame'; viewId: string; compositeId: string },
  x: number,
  y: number,
): void {
  if (parsed.mode !== 'frame' || parsed.viewId !== viewId) return;
  upgradeWireToV2(ydoc);
  const project = archProjectFromYDoc(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) return;
  const list = readCompositesFromView(vm);
  const idx = list.findIndex((c) => c.id === parsed.compositeId);
  if (idx < 0) return;
  const prev = list[idx]!;
  if ((prev.layoutMode ?? 'bundle') !== 'frame') return;
  const dx = x - prev.x;
  const dy = y - prev.y;
  if (dx === 0 && dy === 0) return;

  const skip = new Set<string>();
  for (const tl of project.timeLayers ?? []) {
    if (tl.visible === false) skip.add(tl.id);
  }
  let mergedView;
  try {
    const { merged } = composeTimeLayeredProject(project, timeLayerId, { skipLayerIds: skip });
    mergedView = merged.views.find((v) => v.id === viewId);
  } catch {
    return;
  }
  if (!mergedView) return;

  const collectSubtreeElements = (compositeId: string): string[] => {
    const cs = list.find((c) => c.id === compositeId);
    if (!cs) return [];
    const out = [...cs.memberElementIds];
    for (const cid of cs.memberCompositeIds ?? []) out.push(...collectSubtreeElements(cid));
    return out;
  };

  const nextList = translateFrameSubtreeInList(list, parsed.compositeId, dx, dy, null);
  ydoc.transact(() => writeCompositesToView(vm, nextList));

  for (const mid of collectSubtreeElements(parsed.compositeId)) {
    const vn = mergedView.viewNodes.find((n) => n.elementId === mid);
    if (!vn) continue;
    upsertViewNodePatchInTimeLayer(ydoc, timeLayerId, viewId, mid, {
      x: vn.x + dx,
      y: vn.y + dy,
    });
  }
}

export function yPatchNodePosition(ydoc: YDoc, nodeId: string, x: number, y: number): void {
  if (isWireV2(ydoc)) {
    const vnRoot = viewNodesMapFor(ydoc, activeViewId(ydoc));
    const inner = viewNodeInnerByDiagramOrElementId(vnRoot, nodeId);
    if (!isYMapLike(inner)) return;
    ydoc.transact(() => {
      inner.set('x', x);
      inner.set('y', y);
    });
    return;
  }
  const inner = nodesMap(ydoc).get(nodeId);
  if (!isYMapLike(inner)) return;
  ydoc.transact(() => {
    inner.set('x', x);
    inner.set('y', y);
  });
}

export function yBatchPatchNodePositions(
  ydoc: YDoc,
  moves: readonly { id: string; x: number; y: number }[],
): void {
  if (moves.length === 0) return;
  ydoc.transact(() => {
    if (isWireV2(ydoc)) {
      const viewId = activeViewId(ydoc);
      const vnRoot = viewNodesMapFor(ydoc, viewId);
      for (const { id, x, y } of moves) {
        const inner = viewNodeInnerByDiagramOrElementId(vnRoot, id);
        if (isYMapLike(inner)) {
          inner.set('x', x);
          inner.set('y', y);
          continue;
        }
        const parsed = parseSyntheticCompositeDiagramId(id);
        if (!parsed || parsed.viewId !== viewId) continue;
        applySyntheticCompositeMove(ydoc, parsed, x, y);
      }
      return;
    }
    const root = nodesMap(ydoc);
    for (const { id, x, y } of moves) {
      const inner = root.get(id);
      if (isYMapLike(inner)) {
        inner.set('x', x);
        inner.set('y', y);
      }
    }
  });
}

/**
 * Frame composite: members stay visible; moving the frame updates member positions.
 * Validates with {@link parseArchProjectValue} after write.
 */
export function createFrameCompositeFromSelection(
  ydoc: YDoc,
  viewId: string,
  memberElementIds: string[],
  opts?: {
    label?: string;
    padding?: number;
    memberCompositeIds?: string[];
    /** Slice-only group: hidden on Base and other time layers (see `timeLayerScopeId` on composite). */
    timeLayerScopeId?: string;
    /** Frame bounds from the active rendered spec (e.g. time-slice positions); overrides base `viewNodes` bbox. */
    frameRect?: { x: number; y: number; width: number; height: number };
  },
): string {
  upgradeWireToV2(ydoc);
  const uniq = [...new Set(memberElementIds)].filter((id) => id.length > 0);
  const compUniq = [...new Set(opts?.memberCompositeIds ?? [])].filter((id) => id.length > 0);
  if (uniq.length === 0 && compUniq.length === 0) {
    throw new Error('Select at least one element or frame to group');
  }
  const project = archProjectFromYDoc(ydoc);
  const view = project.views.find((v) => v.id === viewId);
  if (!view) throw new Error(`View not found: ${viewId}`);
  const claimedElements = new Map<string, string>();
  for (const cs of view.compositeSymbols ?? []) {
    for (const m of cs.memberElementIds) claimedElements.set(m, cs.id);
  }
  for (const id of uniq) {
    const other = claimedElements.get(id);
    if (other !== undefined) {
      throw new Error(`Element ${id} is already in composite "${other}"`);
    }
  }
  for (const cid of compUniq) {
    const child = view.compositeSymbols?.find((c) => c.id === cid);
    if (!child || (child.layoutMode ?? 'bundle') !== 'frame') {
      throw new Error(`Nested composite must be an existing frame: ${cid}`);
    }
  }
  const padding = opts?.padding ?? 24;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  if (!opts?.frameRect) {
    for (const id of uniq) {
      const vn = view.viewNodes.find((x) => x.elementId === id);
      if (!vn) throw new Error(`No placement in this view for element: ${id}`);
      const w = vn.width ?? NODE_WIDTH;
      const h = vn.height ?? NODE_HEIGHT;
      minX = Math.min(minX, vn.x);
      minY = Math.min(minY, vn.y);
      maxX = Math.max(maxX, vn.x + w);
      maxY = Math.max(maxY, vn.y + h);
    }
    for (const cid of compUniq) {
      const child = view.compositeSymbols!.find((c) => c.id === cid)!;
      minX = Math.min(minX, child.x);
      minY = Math.min(minY, child.y);
      maxX = Math.max(maxX, child.x + child.width);
      maxY = Math.max(maxY, child.y + child.height);
    }
  }
  if (!opts?.frameRect && !opts?.timeLayerScopeId) {
    for (const id of uniq) {
      const vn = view.viewNodes.find((x) => x.elementId === id);
      if (!vn) throw new Error(`No placement in this view for element: ${id}`);
    }
  }
  const gid = `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const cs: ViewCompositeSymbol = {
    id: gid,
    domainLabel: (opts?.label ?? 'Group').trim() || 'Group',
    x: opts?.frameRect ? opts.frameRect.x : minX - padding,
    y: opts?.frameRect ? opts.frameRect.y : minY - padding,
    width: opts?.frameRect ? opts.frameRect.width : Math.max(120, maxX - minX + padding * 2),
    height: opts?.frameRect ? opts.frameRect.height : Math.max(80, maxY - minY + padding * 2),
    memberElementIds: uniq,
    ...(compUniq.length > 0 ? { memberCompositeIds: compUniq } : {}),
    layoutMode: 'frame',
    stroke: '#94a3b8',
    fill: 'rgba(30,41,59,0.45)',
    ...(opts?.timeLayerScopeId ? { timeLayerScopeId: opts.timeLayerScopeId } : {}),
  };
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) throw new Error(`View map missing: ${viewId}`);
  let list = readCompositesFromView(vm);
  if (compUniq.length > 0) {
    list = list.map((c) => ({
      ...c,
      memberCompositeIds: (c.memberCompositeIds ?? []).filter((id) => !compUniq.includes(id)),
    }));
  }
  list = [...list, cs];
  ydoc.transact(() => writeCompositesToView(vm, list));
  archProjectFromYDoc(ydoc);
  return gid;
}

/** Collapse a frame grouping to a bundled domain aggregate (removes member view placements). */
export function promoteFrameCompositeToDomainBundle(ydoc: YDoc, viewId: string, compositeId: string): void {
  upgradeWireToV2(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) throw new Error(`View not found: ${viewId}`);
  const list = readCompositesFromView(vm);
  const idx = list.findIndex((c) => c.id === compositeId);
  if (idx < 0) throw new Error(`Composite not found: ${compositeId}`);
  const cs = list[idx]!;
  if ((cs.layoutMode ?? 'bundle') !== 'frame') {
    throw new Error('Only frame groupings can be collapsed into a domain bundle');
  }
  const vnRoot = vm.get(VIEW_KEY_NODES);
  ydoc.transact(() => {
    if (isYMapLike(vnRoot)) {
      for (const mid of cs.memberElementIds) {
        vnRoot.delete(mid);
      }
    }
    const next = [...list];
    next[idx] = { ...cs, layoutMode: 'bundle' };
    writeCompositesToView(vm, next);
  });
  archProjectFromYDoc(ydoc);
}

export function patchViewCompositeSymbol(
  ydoc: YDoc,
  viewId: string,
  compositeId: string,
  patch: Partial<
    Pick<
      ViewCompositeSymbol,
      | 'domainLabel'
      | 'documentation'
      | 'x'
      | 'y'
      | 'width'
      | 'height'
      | 'stroke'
      | 'fill'
      | 'kind'
      | 'icon'
      | 'layoutMode'
      | 'collapsed'
    >
  >,
): void {
  upgradeWireToV2(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) throw new Error(`View not found: ${viewId}`);
  const list = readCompositesFromView(vm);
  const idx = list.findIndex((c) => c.id === compositeId);
  if (idx < 0) throw new Error(`Composite not found: ${compositeId}`);
  const next = [...list];
  next[idx] = { ...list[idx]!, ...patch };
  ydoc.transact(() => writeCompositesToView(vm, next));
  archProjectFromYDoc(ydoc);
}

export function setCompositeCollapsed(
  ydoc: YDoc,
  viewId: string,
  compositeId: string,
  collapsed: boolean,
): void {
  patchViewCompositeSymbol(ydoc, viewId, compositeId, { collapsed });
}

export function deleteViewCompositeSymbol(ydoc: YDoc, viewId: string, compositeId: string): void {
  upgradeWireToV2(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) throw new Error(`View not found: ${viewId}`);
  const prev = readCompositesFromView(vm);
  if (!prev.some((c) => c.id === compositeId)) throw new Error(`Composite not found: ${compositeId}`);
  const list = prev
    .filter((c) => c.id !== compositeId)
    .map((c) => ({
      ...c,
      memberCompositeIds: (c.memberCompositeIds ?? []).filter((id) => id !== compositeId),
    }));
  ydoc.transact(() => writeCompositesToView(vm, list));
  archProjectFromYDoc(ydoc);
}

function centerInsideFrame(cx: number, cy: number, cs: ViewCompositeSymbol): boolean {
  return cx >= cs.x && cx <= cs.x + cs.width && cy >= cs.y && cy <= cs.y + cs.height;
}

/**
 * After moves, attach/detach elements and nested frames to `layoutMode: 'frame'` composites
 * by bbox center vs frame rect (smallest containing frame wins). Drops empty frame composites.
 */
export function syncFrameCompositeMembershipFromRenderedSpec(
  ydoc: YDoc,
  viewId: string,
  spec: DiagramSpec,
): void {
  upgradeWireToV2(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) return;
  let listMut = readCompositesFromView(vm);
  if (!listMut.some((c) => (c.layoutMode ?? 'bundle') === 'frame')) return;

  const centers = new Map<string, { cx: number; cy: number }>();
  for (const n of spec.nodes) {
    const sem = n.archElementId;
    if (!sem || n.type === 'GROUPING') continue;
    const w = n.width ?? NODE_WIDTH;
    const h = n.height ?? NODE_HEIGHT;
    centers.set(sem, { cx: n.x + w / 2, cy: n.y + h / 2 });
  }

  let changed = false;
  for (const [sem, pt] of centers) {
    const want = listMut
      .filter((c) => (c.layoutMode ?? 'bundle') === 'frame')
      .filter((c) => centerInsideFrame(pt.cx, pt.cy, c))
      .sort((a, b) => a.width * a.height - b.width * b.height)[0];
    const have = listMut.find(
      (c) => (c.layoutMode ?? 'bundle') === 'frame' && c.memberElementIds.includes(sem),
    );

    if (want) {
      if (!have || have.id !== want.id) {
        listMut = listMut.map((c) => {
          if (c.memberElementIds.includes(sem) && c.id !== want.id) {
            return { ...c, memberElementIds: c.memberElementIds.filter((m) => m !== sem) };
          }
          if (c.id === want.id && !c.memberElementIds.includes(sem)) {
            return { ...c, memberElementIds: [...c.memberElementIds, sem] };
          }
          return c;
        });
        changed = true;
      }
    } else if (have) {
      listMut = listMut.map((c) =>
        c.id === have.id ? { ...c, memberElementIds: c.memberElementIds.filter((m) => m !== sem) } : c,
      );
      changed = true;
    }
  }

  const frameCenters = new Map<string, { cx: number; cy: number }>();
  for (const n of spec.nodes) {
    if (n.type !== 'GROUPING') continue;
    const parsed = parseSyntheticCompositeDiagramId(n.id);
    if (!parsed || parsed.mode !== 'frame') continue;
    const w = n.width ?? NODE_WIDTH;
    const h = n.height ?? NODE_HEIGHT;
    frameCenters.set(parsed.compositeId, { cx: n.x + w / 2, cy: n.y + h / 2 });
  }

  for (const [childId, pt] of frameCenters) {
    const childDesc = descendantCompositeIds(listMut, childId);
    const want = listMut
      .filter((c) => (c.layoutMode ?? 'bundle') === 'frame')
      .filter((c) => c.id !== childId && !childDesc.has(c.id))
      .filter((c) => centerInsideFrame(pt.cx, pt.cy, c))
      .sort((a, b) => a.width * a.height - b.width * b.height)[0];
    const have = listMut.find(
      (c) =>
        (c.layoutMode ?? 'bundle') === 'frame' && (c.memberCompositeIds ?? []).includes(childId),
    );

    if (want) {
      if (!have || have.id !== want.id) {
        listMut = listMut.map((c) => {
          if ((c.memberCompositeIds ?? []).includes(childId) && c.id !== want.id) {
            return {
              ...c,
              memberCompositeIds: (c.memberCompositeIds ?? []).filter((m) => m !== childId),
            };
          }
          if (c.id === want.id && !(c.memberCompositeIds ?? []).includes(childId)) {
            return { ...c, memberCompositeIds: [...(c.memberCompositeIds ?? []), childId] };
          }
          return c;
        });
        changed = true;
      }
    } else if (have) {
      listMut = listMut.map((c) =>
        c.id === have.id
          ? { ...c, memberCompositeIds: (c.memberCompositeIds ?? []).filter((m) => m !== childId) }
          : c,
      );
      changed = true;
    }
  }

  listMut = listMut.filter(
    (c) => (c.layoutMode ?? 'bundle') !== 'frame' || compositeHasMembers(c),
  );
  if (changed) {
    ydoc.transact(() => writeCompositesToView(vm, listMut));
    archProjectFromYDoc(ydoc);
  }
}

/** Remove an element id from every frame composite in the view (does not move the node). */
export function removeElementFromAllFrameComposites(ydoc: YDoc, viewId: string, elementId: string): void {
  upgradeWireToV2(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) throw new Error(`View not found: ${viewId}`);
  const prev = readCompositesFromView(vm);
  const had = prev.some(
    (c) => (c.layoutMode ?? 'bundle') === 'frame' && c.memberElementIds.includes(elementId),
  );
  if (!had) return;
  const next = prev
    .map((c) =>
      (c.layoutMode ?? 'bundle') === 'frame'
        ? { ...c, memberElementIds: c.memberElementIds.filter((m) => m !== elementId) }
        : c,
    )
    .filter((c) => (c.layoutMode ?? 'bundle') !== 'frame' || compositeHasMembers(c));
  ydoc.transact(() => writeCompositesToView(vm, next));
  archProjectFromYDoc(ydoc);
}

export function yUpdateNodeFromDiagram(ydoc: YDoc, node: DiagramNode): void {
  yWriteNode(ydoc, node);
}

export function subscribeDiagram(
  ydoc: YDoc,
  fn: (payload: {
    spec: DiagramSpec;
    ghostUnderlay: DiagramSpec | null;
    positionGhosts: DiagramNode[];
  }) => void,
): () => void {
  const run = (): void => {
    try {
      fn(diagramRenderPayloadFromYDoc(ydoc));
    } catch {
      /* transient invalid state during multi-step remote transactions */
    }
  };
  ydoc.on('update', run);
  run();
  return () => {
    ydoc.off('update', run);
  };
}

/**
 * Force the wire shape to v2. Migrates any legacy flat v1 content; for empty
 * docs writes an empty ArchProject with a single `default` view. Idempotent.
 *
 * Called from every v2-only mutator (view CRUD, project rename, project
 * replace) so the UI never has to track wire version itself. Use
 * `ensureDocShape` when opening documents to normalize legacy flat Y.Map
 * layouts and enforce wire v2 meta.
 */
function upgradeWireToV2(ydoc: YDoc): void {
  ydoc.transact(() => {
    const m = metaMap(ydoc);
    if (m.get('version') !== 2) {
      const projectName = projectNameFromMeta(ydoc);
      const spec: DiagramSpec = hasLegacyFlatContent(ydoc)
        ? readFlatDiagramSpecFromYMaps(ydoc)
        : { nodes: [], edges: [] };
      const project = diagramSpecToArchProject(spec, projectName);
      writeArchProjectToYDoc(ydoc, project);
      m.set('version', 2);
      const active = m.get('activeViewId');
      if (typeof active !== 'string' || active.length === 0) {
        m.set('activeViewId', project.views[0]!.id);
      }
    }
    ensureDefaultViewSkeleton(ydoc);
  });
}

/** Read the active view id (defaults to `'default'` if unset). */
export function getActiveViewId(ydoc: YDoc): string {
  return activeViewId(ydoc);
}

/** Promote the named view to active. Throws if the view does not exist. */
export function setActiveViewId(ydoc: YDoc, viewId: string): void {
  upgradeWireToV2(ydoc);
  const root = viewsRoot(ydoc);
  if (!isYMapLike(root.get(viewId))) {
    const ids: string[] = [];
    root.forEach((_v, id) => ids.push(id));
    throw new Error(`View not found: ${viewId}. Available views: ${ids.join(', ')}`);
  }
  metaMap(ydoc).set('activeViewId', viewId);
}

/** Return the list of `{id,name}` views in insertion order. */
export function listViews(ydoc: YDoc): { id: string; name: string }[] {
  const out: { id: string; name: string }[] = [];
  viewsRoot(ydoc).forEach((vm, id) => {
    if (!isYMapLike(vm)) return;
    const name = String(vm.get(VIEW_KEY_NAME) ?? id);
    out.push({ id, name });
  });
  if (out.length === 0) {
    out.push({ id: DEFAULT_VIEW_ID, name: 'Default View' });
  }
  return out;
}

function slugifyViewId(name: string, existing: ReadonlySet<string>): string {
  let base = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (base.length === 0) base = 'view';
  if (!existing.has(base)) return base;
  let i = 2;
  while (existing.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/**
 * Create an empty view derived from `name`. The id is a slug of `name`,
 * deduped against existing view ids. Returns the new view id.
 */
export function createView(ydoc: YDoc, name: string): string {
  const trimmed = (name ?? '').trim();
  if (trimmed.length === 0) throw new Error('View name cannot be empty');
  upgradeWireToV2(ydoc);
  const root = viewsRoot(ydoc);
  const existing = new Set<string>();
  root.forEach((_v, id) => existing.add(id));
  const id = slugifyViewId(trimmed, existing);
  ydoc.transact(() => {
    const vm = createSiblingMap<unknown>(root);
    root.set(id, vm);
    vm.set(VIEW_KEY_NAME, trimmed);
    const vn = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_NODES, vn);
    const ve = createSiblingMap<unknown>(vm);
    vm.set(VIEW_KEY_EDGES, ve);
  });
  return id;
}

/** Edge path style for one view (presentation; not time-layered). */
export function getViewEdgeRouting(ydoc: YDoc, viewId: string): 'curved' | 'orthogonal' {
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) return 'curved';
  const v = vm.get(VIEW_KEY_EDGE_ROUTING);
  return v === 'orthogonal' ? 'orthogonal' : 'curved';
}

/** Set (or reset to default `curved`) the edge path style for one view. */
export function setViewEdgeRouting(
  ydoc: YDoc,
  viewId: string,
  routing: 'curved' | 'orthogonal',
): void {
  upgradeWireToV2(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) throw new Error(`View not found: ${viewId}`);
  ydoc.transact(() => {
    if (routing === 'curved') vm.delete(VIEW_KEY_EDGE_ROUTING);
    else vm.set(VIEW_KEY_EDGE_ROUTING, routing);
  });
}

/** Update the display name of an existing view. Throws on missing id. */
export function renameView(ydoc: YDoc, viewId: string, name: string): void {
  const trimmed = (name ?? '').trim();
  if (trimmed.length === 0) throw new Error('View name cannot be empty');
  upgradeWireToV2(ydoc);
  const vm = viewsRoot(ydoc).get(viewId);
  if (!isYMapLike(vm)) throw new Error(`View not found: ${viewId}`);
  vm.set(VIEW_KEY_NAME, trimmed);
}

/**
 * Remove a view. Refuses to delete the last remaining view; if the deleted
 * view was active, the active view rebases to the first remaining view.
 */
export function deleteView(ydoc: YDoc, viewId: string): void {
  upgradeWireToV2(ydoc);
  const root = viewsRoot(ydoc);
  if (!isYMapLike(root.get(viewId))) throw new Error(`View not found: ${viewId}`);
  if (root.size <= 1) throw new Error('Cannot delete the last remaining view');
  ydoc.transact(() => {
    root.delete(viewId);
    if (activeViewId(ydoc) === viewId) {
      const first = listViews(ydoc)[0];
      if (first) metaMap(ydoc).set('activeViewId', first.id);
    }
  });
}

/** Read the project name from `meta.name` (defaults to the legacy fallback). */
export function getProjectName(ydoc: YDoc): string {
  return projectNameFromMeta(ydoc);
}

/** Update the project name (`meta.name`). */
export function setProjectName(ydoc: YDoc, name: string): void {
  const trimmed = (name ?? '').trim();
  if (trimmed.length === 0) throw new Error('Project name cannot be empty');
  metaMap(ydoc).set('name', trimmed);
}

/**
 * Replace the entire ArchProject (all elements/relations/views). Used when
 * importing a `.archjson`. Always lands on wire v2 with the project's first
 * view set as active.
 */
export function replaceProjectInYDoc(ydoc: YDoc, project: ArchProject): void {
  const validated = parseArchProjectValue(project);
  ydoc.transact(() => {
    metaMap(ydoc).set('version', 2);
    const firstView = validated.views[0]!;
    metaMap(ydoc).set('activeViewId', firstView.id);
    metaMap(ydoc).set('activeTimeLayerId', 'base');
    metaMap(ydoc).delete('compareMode');
    writeArchProjectToYDoc(ydoc, validated);
  });
}

/**
 * Subscribe to project-name changes (`meta.name`). Fires once immediately
 * with the current value.
 */
export function subscribeProjectName(ydoc: YDoc, fn: (name: string) => void): () => void {
  const m = metaMap(ydoc);
  const onMeta = (event: YMapEvent<number | string>): void => {
    if (event.keysChanged.has('name')) fn(projectNameFromMeta(ydoc));
  };
  m.observe(onMeta);
  fn(projectNameFromMeta(ydoc));
  return () => {
    m.unobserve(onMeta);
  };
}

/**
 * Subscribe to view-list and active-view changes. Fires once immediately and
 * after every Y.Doc update; the consumer is responsible for cheap diffing.
 */
export function subscribeViews(
  ydoc: YDoc,
  fn: (views: { id: string; name: string }[], activeId: string) => void,
): () => void {
  const run = (): void => {
    try {
      fn(listViews(ydoc), activeViewId(ydoc));
    } catch {
      /* transient invalid state during multi-step remote transactions */
    }
  };
  ydoc.on('update', run);
  run();
  return () => {
    ydoc.off('update', run);
  };
}

function cloneTimeLayers(layers: ArchTimeLayer[]): ArchTimeLayer[] {
  return JSON.parse(JSON.stringify(layers)) as ArchTimeLayer[];
}

/** Active evolution slice id, or `'base'` for the canonical project graph. */
export function getActiveTimeLayerId(ydoc: YDoc): string {
  const v = metaMap(ydoc).get('activeTimeLayerId');
  return typeof v === 'string' && v.length > 0 ? v : 'base';
}

export function setActiveTimeLayerId(ydoc: YDoc, id: 'base' | string): void {
  upgradeWireToV2(ydoc);
  metaMap(ydoc).set('activeTimeLayerId', id);
}

export function getCompareMode(ydoc: YDoc): 'none' | 'base' | 'previous' {
  const v = metaMap(ydoc).get('compareMode');
  if (v === 'base' || v === 'previous') return v;
  return 'none';
}

export function setCompareMode(ydoc: YDoc, mode: 'none' | 'base' | 'previous'): void {
  upgradeWireToV2(ydoc);
  const m = metaMap(ydoc);
  if (mode === 'none') m.delete('compareMode');
  else m.set('compareMode', mode);
}

export type TimeLayerListEntry = {
  id: string;
  label: string;
  orderIndex: number;
  visible: boolean;
};

export type TimeLayersUiState = {
  activeTimeLayerId: string;
  compareMode: 'none' | 'base' | 'previous';
  layers: TimeLayerListEntry[];
};

function readTimeLayersUiState(ydoc: YDoc): TimeLayersUiState {
  const layers = readTimeLayersFromYDoc(ydoc) ?? [];
  return {
    activeTimeLayerId: getActiveTimeLayerId(ydoc),
    compareMode: getCompareMode(ydoc),
    layers: layers.map((l) => ({
      id: l.id,
      label: l.label,
      orderIndex: l.orderIndex,
      visible: l.visible !== false,
    })),
  };
}

/** Subscribe to time-layer list, visibility, active slice, and compare mode. */
export function subscribeTimeLayers(ydoc: YDoc, fn: (state: TimeLayersUiState) => void): () => void {
  const run = (): void => {
    try {
      fn(readTimeLayersUiState(ydoc));
    } catch {
      /* transient invalid state */
    }
  };
  ydoc.on('update', run);
  run();
  return () => {
    ydoc.off('update', run);
  };
}

/** Append a new ordered time slice with empty deltas. */
export function createTimeLayerInYDoc(ydoc: YDoc, id: string, label: string): void {
  upgradeWireToV2(ydoc);
  const nextId = id.trim();
  if (nextId.length === 0) throw new Error('Time layer id cannot be empty');
  if (nextId === 'base') throw new Error('"base" is reserved for the canonical graph');
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  if (layers.some((l) => l.id === nextId)) {
    throw new Error(`Time layer already exists: ${nextId}`);
  }
  const maxOrder = layers.length === 0 ? 0 : Math.max(...layers.map((l) => l.orderIndex));
  layers.push({
    id: nextId,
    label,
    orderIndex: maxOrder + 1,
    elementDeltas: [],
    relationDeltas: [],
    viewPatches: {},
  });
  ydoc.transact(() => {
    writeTimeLayersToYDoc(ydoc, layers);
    metaMap(ydoc).set('activeTimeLayerId', nextId);
  });
}

/** Remove this slice’s patches / deprecations for a baseline element (undo edits; element stays on canvas as inherited). */
export function revertBaselineElementOverridesInTimeLayer(ydoc: YDoc, layerId: string, elementId: string): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const deltas = layer.elementDeltas.filter((d) => {
    if (d.op === 'patch' && d.id === elementId) return false;
    if (d.op === 'deprecate' && d.id === elementId) return false;
    if (d.op === 'remove' && d.id === elementId) return false;
    if (d.op === 'add' && d.element.id === elementId) return false;
    return true;
  });
  const vp = { ...(layer.viewPatches ?? {}) };
  for (const vid of Object.keys(vp)) {
    const p = vp[vid];
    if (!p?.viewNodePatches?.length) continue;
    vp[vid] = {
      ...p,
      viewNodePatches: p.viewNodePatches.filter((row) => row.elementId !== elementId),
    };
  }
  layers[idx] = { ...layer, elementDeltas: deltas, viewPatches: vp };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

export function setTimeLayerVisibleInYDoc(ydoc: YDoc, layerId: string, visible: boolean): void {
  upgradeWireToV2(ydoc);
  const layers = readTimeLayersFromYDoc(ydoc);
  if (!layers) return;
  const next = layers.map((l) => {
    if (l.id !== layerId) return l;
    if (visible) {
      const { visible: _v, ...rest } = l;
      return rest as ArchTimeLayer;
    }
    return { ...l, visible: false };
  });
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, next));
}

/** Merge a semantic element patch into the active time layer (copy-on-write vs base). */
export function upsertElementPatchInTimeLayer(
  ydoc: YDoc,
  layerId: string,
  elementId: string,
  patch: Partial<ArchElement>,
): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const deltas = [...layer.elementDeltas];
  const pIdx = deltas.findIndex((d) => d.op === 'patch' && d.id === elementId);
  if (pIdx >= 0) {
    const prev = deltas[pIdx] as { op: 'patch'; id: string; patch: Record<string, unknown> };
    deltas[pIdx] = {
      op: 'patch',
      id: elementId,
      patch: { ...prev.patch, ...patch },
    } as (typeof deltas)[number];
  } else {
    deltas.push({ op: 'patch', id: elementId, patch });
  }
  layers[idx] = { ...layer, elementDeltas: deltas };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

/** Record a layout override for one view in a time layer. */
export function upsertViewNodePatchInTimeLayer(
  ydoc: YDoc,
  layerId: string,
  viewId: string,
  elementId: string,
  patch: Partial<ViewNode>,
): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const vp = { ...(layer.viewPatches ?? {}) };
  const curPatch = vp[viewId] ?? { viewNodePatches: [] };
  const patches = [...(curPatch.viewNodePatches ?? [])];
  const j = patches.findIndex((p) => p.elementId === elementId);
  if (j >= 0) {
    patches[j] = { elementId, patch: { ...patches[j]!.patch, ...patch } };
  } else {
    patches.push({ elementId, patch });
  }
  vp[viewId] = { ...curPatch, viewNodePatches: patches };
  layers[idx] = { ...layer, viewPatches: vp };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

/** Add a new element that only exists from this time layer onward (plus view placement). */
export function appendElementAddInTimeLayer(
  ydoc: YDoc,
  layerId: string,
  element: ArchElement,
  viewId: string,
  viewNodePatch: Partial<ViewNode> & { x: number; y: number },
): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const deltas = [...layer.elementDeltas, { op: 'add' as const, element }];
  const vp = { ...(layer.viewPatches ?? {}) };
  const curPatch = vp[viewId] ?? { viewNodePatches: [] };
  const patches = [...(curPatch.viewNodePatches ?? []), { elementId: element.id, patch: viewNodePatch }];
  vp[viewId] = { ...curPatch, viewNodePatches: patches };
  layers[idx] = { ...layer, elementDeltas: deltas, viewPatches: vp };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

export function appendElementDeprecateInTimeLayer(ydoc: YDoc, layerId: string, elementId: string): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const deltas = [...layer.elementDeltas, { op: 'deprecate' as const, id: elementId }];
  layers[idx] = { ...layer, elementDeltas: deltas };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

/** Remove an element that was introduced only via `{ op: 'add' }` in this slice. */
export function removeSliceOnlyElementFromTimeLayer(ydoc: YDoc, layerId: string, elementId: string): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const hadAdd = layer.elementDeltas.some((d) => d.op === 'add' && d.element.id === elementId);
  if (!hadAdd) {
    throw new Error('Only elements created in this time layer can be removed without deprecating the baseline');
  }
  const deltas = layer.elementDeltas.filter((d) => !(d.op === 'add' && d.element.id === elementId));
  const vp = { ...(layer.viewPatches ?? {}) };
  for (const vid of Object.keys(vp)) {
    const p = vp[vid];
    if (!p?.viewNodePatches?.length) continue;
    vp[vid] = {
      ...p,
      viewNodePatches: p.viewNodePatches.filter((x) => x.elementId !== elementId),
    };
  }
  layers[idx] = { ...layer, elementDeltas: deltas, viewPatches: vp };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

export function appendRelationAddInTimeLayer(ydoc: YDoc, layerId: string, relation: ArchRelation): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const deltas = [...layer.relationDeltas, { op: 'add' as const, relation }];
  layers[idx] = { ...layer, relationDeltas: deltas };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

export function appendRelationDeprecateInTimeLayer(ydoc: YDoc, layerId: string, relationId: string): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const deltas = [...layer.relationDeltas, { op: 'deprecate' as const, id: relationId }];
  layers[idx] = { ...layer, relationDeltas: deltas };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

/** Remove a relation that was introduced only via `{ op: 'add' }` in this slice. */
export function removeSliceOnlyRelationFromTimeLayer(ydoc: YDoc, layerId: string, relationId: string): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const hadAdd = layer.relationDeltas.some((d) => d.op === 'add' && d.relation.id === relationId);
  if (!hadAdd) {
    throw new Error('Only relations created in this time layer can be removed without deprecating the baseline');
  }
  const deltas = layer.relationDeltas.filter((d) => !(d.op === 'add' && d.relation.id === relationId));
  layers[idx] = { ...layer, relationDeltas: deltas };
  ydoc.transact(() => {
    writeTimeLayersToYDoc(ydoc, layers);
    // Route/flow patches may have created a real viewEdge for this slice-only relation.
    viewsRoot(ydoc).forEach((vm) => {
      if (!isYMapLike(vm)) return;
      const veRoot = vm.get(VIEW_KEY_EDGES);
      if (isYMapLike(veRoot)) veRoot.delete(relationId);
    });
  });
}

/**
 * Mark the inherited baseline element deprecated in this slice and introduce a replacement
 * element (new id) with its own view placement — keeps the baseline row visible as "planned change".
 */
export function forkInheritedElementInTimeLayer(
  ydoc: YDoc,
  layerId: string,
  previousElementId: string,
  replacement: ArchElement,
  viewId: string,
  viewNodeSeed: Partial<ViewNode> & { x: number; y: number },
): void {
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) throw new Error(`Time layer not found: ${layerId}`);
  const layer = layers[idx]!;
  const deltas: TimeLayerElementDelta[] = [
    ...layer.elementDeltas,
    { op: 'deprecate', id: previousElementId },
    { op: 'add', element: replacement },
  ];
  const vp = { ...(layer.viewPatches ?? {}) };
  const curPatch = vp[viewId] ?? { viewNodePatches: [] };
  const patches = [...(curPatch.viewNodePatches ?? [])];
  const j = patches.findIndex((p) => p.elementId === previousElementId);
  if (j >= 0) patches.splice(j, 1);
  const { elementId: _omitEl, ...viewPatchBody } = { ...viewNodeSeed };
  patches.push({
    elementId: replacement.id,
    patch: viewPatchBody,
  });
  vp[viewId] = { ...curPatch, viewNodePatches: patches };
  layers[idx] = { ...layer, elementDeltas: deltas, viewPatches: vp };
  ydoc.transact(() => writeTimeLayersToYDoc(ydoc, layers));
}

export function deleteTimeLayerFromYDoc(ydoc: YDoc, layerId: string): void {
  if (layerId === 'base') throw new Error('Cannot delete the base layer');
  upgradeWireToV2(ydoc);
  const layers = cloneTimeLayers(readTimeLayersFromYDoc(ydoc) ?? []);
  const next = layers.filter((l) => l.id !== layerId);
  if (next.length === layers.length) throw new Error(`Time layer not found: ${layerId}`);
  ydoc.transact(() => {
    writeTimeLayersToYDoc(ydoc, next);
    if (getActiveTimeLayerId(ydoc) === layerId) {
      metaMap(ydoc).set('activeTimeLayerId', 'base');
    }
  });
}
