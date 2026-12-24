// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Operation validation and preview for `canvas_act`
 * (lw-chg-004-mcp-canvas-snapshot-act, LW-FR-AGT-012).
 *
 * Operations run against a base revision: `add_element`, `add_relation`,
 * `update_element`, `remove`, `place`. `tempId` names an object created by an
 * earlier operation of the same call so later operations can refer to it.
 * Validation is atomic: if any operation fails, no proposal is created and
 * every failing index is reported.
 */
import {
  ARCH_ELEMENT_SEMANTICS,
  ARCH_RELATION_TYPES,
  catalogDefaultSize,
  findView,
  groupingError,
  parseArchProjectValue,
  propertyAllowedValues,
  type ArchElement,
  type ArchProject,
  type ArchRelation,
} from '@linked-workspace/arch-core';
import type { EvidenceItem, ProposalOperation } from './proposals.js';
import { validateLayout } from './layout-validation.js';
import { layoutBoxes } from './elk-layout.js';

const PLACE_W = 160;
const PLACE_H = 64;

function boxOf(n: { x: number; y: number; width?: number; height?: number }): { x: number; y: number; w: number; h: number } {
  return { x: n.x, y: n.y, w: n.width ?? PLACE_W, h: n.height ?? PLACE_H };
}

/**
 * lw-chg-015: default node size from the catalog for an element id, falling
 * back to the historical place size for unknown types.
 */
function defaultSizeOf(project: ArchProject, elementId: string): { w: number; h: number } {
  const el = project.elements.find((e) => e.id === elementId);
  const d = el ? catalogDefaultSize(el.type) : undefined;
  return { w: d?.w ?? PLACE_W, h: d?.h ?? PLACE_H };
}

/**
 * lw-chg-015 AC-2: validate a properties object against the property registry.
 * Returns an error details object (with `allowed`) or null.
 */
function validatePropertiesAgainstRegistry(props: unknown): { message: string; details: Record<string, unknown> } | null {
  if (typeof props !== 'object' || props === null || Array.isArray(props)) return null;
  for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
    const allowed = propertyAllowedValues(key);
    if (allowed && typeof value === 'string' && !allowed.includes(value)) {
      return {
        message: `property "${key}" has unknown value "${value}"`,
        details: { allowed, key, value },
      };
    }
  }
  return null;
}

function rectsHit(
  x: number,
  y: number,
  w: number,
  h: number,
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y;
}

function hitsAny(
  nodes: { elementId: string; x: number; y: number; width?: number; height?: number }[],
  x: number,
  y: number,
  w: number,
  h: number,
  ignore: Set<string>,
): boolean {
  return nodes.some((n) => !ignore.has(n.elementId) && rectsHit(x, y, w, h, boxOf(n)));
}

/** Next free slot along a step. The first candidate is (x, y) itself. */
function firstFree(
  nodes: { elementId: string; x: number; y: number; width?: number; height?: number }[],
  x: number,
  y: number,
  w: number,
  h: number,
  stepX: number,
  stepY: number,
  ignore: Set<string>,
): { x: number; y: number } {
  let px = x;
  let py = y;
  for (let i = 0; i < 40; i++) {
    if (!hitsAny(nodes, px, py, w, h, ignore)) return { x: px, y: py };
    px += stepX;
    py += stepY;
  }
  return { x: px, y: py };
}

function findInsideSlot(
  nodes: { elementId: string; x: number; y: number; width?: number; height?: number }[],
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  nw: number,
  nh: number,
  gap: number,
  pad: number,
  ignore: Set<string>,
): { x: number; y: number } | null {
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const cx = ax + pad + col * (nw + gap);
      const cy = ay + pad + row * (nh + gap);
      if (cx + nw > ax + aw - pad || cy + nh > ay + ah - pad) continue;
      if (!hitsAny(nodes, cx, cy, nw, nh, ignore)) return { x: cx, y: cy };
    }
  }
  return null;
}

export const CANVAS_OPERATIONS = ['add_element', 'update_element', 'add_relation', 'remove', 'place', 'auto_layout', 'update_view', 'upsert_composite', 'remove_composite'] as const;
export type CanvasOperationName = (typeof CANVAS_OPERATIONS)[number];

export type OperationResult = { ok: boolean; id?: string; error?: string; warnings?: { code: string; ref: string; message: string }[] };

export const SOURCE_KINDS = ['agent', 'collector', 'import', 'human'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const EVIDENCE_KINDS = ['trace', 'k8s-event', 'sso-client', 'repo-file', 'requirement', 'manual'] as const;

export type ValidationOutcome =
  | { ok: true; results: OperationResult[] }
  | { ok: false; results: OperationResult[]; errors: { index: number; message: string; details?: Record<string, unknown> }[] };

export const catalogTypes = {
  elements: Object.keys(ARCH_ELEMENT_SEMANTICS),
  relations: Object.keys(ARCH_RELATION_TYPES),
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Validate one operation against the catalog and the current tempId/element state. */
function validateOperation(
  op: ProposalOperation,
  index: number,
  project: ArchProject,
  viewId: string | undefined,
  tempIds: Set<string>,
): { message: string; details?: Record<string, unknown> } | null {
  const fail = (msg: string, details?: Record<string, unknown>) => ({
    message: `operation ${index}: ${msg}`,
    ...(details ? { details } : {}),
  });
  switch (op.op) {
    case 'add_element': {
      if (typeof op.type !== 'string' || !catalogTypes.elements.includes(op.type)) {
        return fail(`type "${op.type ?? ''}" is not in the catalog`);
      }
      if (typeof op.name !== 'string' || op.name.trim().length === 0) return fail('name is required');
      if (op.tempId !== undefined && (typeof op.tempId !== 'string' || !/^[A-Za-z0-9._-]+$/.test(op.tempId))) {
        return fail('tempId is invalid');
      }
      // lw-chg-027: add_element honors the same set contract as update_element.
      if (op.set !== undefined) {
        const setErr = validateElementSet(op.set);
        if (setErr) return fail(setErr.message, setErr.details);
      }
      return null;
    }
    case 'add_relation': {
      if (typeof op.type !== 'string' || !catalogTypes.relations.includes(op.type)) {
        return fail(`type "${op.type ?? ''}" is not in the catalog`);
      }
      for (const ref of [op.source, op.target]) {
        if (typeof ref !== 'string' || ref.length === 0) return fail('source and target are required');
        if (!tempIds.has(ref) && !project.elements.some((e) => e.id === ref)) {
          return fail(`unknown element ref "${ref}"`);
        }
      }
      if (op.source === op.target) return fail('source and target are the same');
      return null;
    }
    case 'update_element': {
      if (typeof op.ref !== 'string' || (!tempIds.has(op.ref) && !project.elements.some((e) => e.id === op.ref))) {
        return fail(`unknown element ref "${op.ref ?? ''}"`);
      }
      const setErr = validateElementSet(op.set);
      if (setErr) return fail(setErr.message, setErr.details);
      return null;
    }
    case 'remove': {
      if (typeof op.ref !== 'string') return fail('ref is required');
      const isElement = tempIds.has(op.ref) || project.elements.some((e) => e.id === op.ref);
      const isRelation = project.relations.some((r) => r.id === op.ref);
      if (!isElement && !isRelation) return fail(`unknown ref "${op.ref}"`);
      return null;
    }
    case 'place': {
      if (typeof op.ref !== 'string' || (!tempIds.has(op.ref) && !project.elements.some((e) => e.id === op.ref))) {
        return fail(`unknown element ref "${op.ref ?? ''}"`);
      }
      // lw-chg-011: place accepts either x/y or a strategy with an anchor.
      const hasStrategy = op.strategy !== undefined;
      if (!hasStrategy && (!isFiniteNumber(op.x) || !isFiniteNumber(op.y))) {
        return fail('x and y are required numbers, or use a strategy with an anchor');
      }
      if (hasStrategy) {
        const strategies = ['below', 'right', 'inside', 'row', 'grid'];
        if (!strategies.includes(op.strategy as string)) return fail(`strategy must be one of ${strategies.join(', ')}`);
        if (typeof op.anchor !== 'string' || op.anchor.length === 0) return fail('anchor is required with a strategy');
        if (op.strategy === 'row' || op.strategy === 'grid') {
          if (!Array.isArray(op.refs) || op.refs.length === 0) return fail(`refs is required for strategy "${op.strategy}"`);
        }
      }
      if (op.w !== undefined && (!isFiniteNumber(op.w) || op.w <= 0)) return fail('w must be a positive number');
      if (op.h !== undefined && (!isFiniteNumber(op.h) || op.h <= 0)) return fail('h must be a positive number');
      void viewId;
      return null;
    }
    case 'auto_layout': {
      // lw-chg-011: auto_layout arranges the nodes of a view or one container.
      if (op.container !== undefined && (typeof op.container !== 'string' || op.container.length === 0)) {
        return fail('container must be a string');
      }
      if (typeof op.container === 'string') {
        const host = findView(project, viewId);
        const known =
          (host.containers ?? []).some((c) => c.id === op.container) ||
          project.elements.some((e) => e.id === op.container && e.type === 'GROUPING');
        if (!known) return fail(`unknown container "${op.container}"`);
      }
      return null;
    }
    // lw-chg-033 P4/E4: new view/composite operations.
    case 'update_view': {
      if (typeof op.viewId !== 'string' || op.viewId.length === 0) return fail('viewId is required');
      const host = findView(project, op.viewId);
      if (!host || host.id !== op.viewId) return fail(`unknown view "${op.viewId}"`);
      if (op.edgeRouting !== undefined && !['orthogonal', 'straight'].includes(op.edgeRouting)) {
        return fail('edgeRouting must be "orthogonal" or "straight"');
      }
      return null;
    }
    case 'upsert_composite': {
      if (typeof op.id !== 'string' || op.id.length === 0) return fail('id is required');
      if (typeof op.label !== 'string' || op.label.length === 0) return fail('label is required');
      if (!isFiniteNumber(op.x) || !isFiniteNumber(op.y)) return fail('x and y are required numbers');
      if (!isFiniteNumber(op.width) || op.width <= 0) return fail('width must be a positive number');
      if (!isFiniteNumber(op.height) || op.height <= 0) return fail('height must be a positive number');
      return null;
    }
    case 'remove_composite': {
      if (typeof op.id !== 'string' || op.id.length === 0) return fail('id is required');
      const host = findView(project, viewId);
      const known = (host.containers ?? []).some((c) => c.id === op.id);
      if (!known) return fail(`unknown composite "${op.id}"`);
      return null;
    }
    default:
      return fail(`unknown op "${String((op as { op?: unknown }).op)}"`);
  }
}

function newId(prefix: string, seed: string, taken: Set<string>): string {
  let base = `${prefix}-${seed.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 24)}`;
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

const LAYOUT_PAD = 24;

/**
 * Run the editor layout command once per container. Inner containers are
 * arranged first, then each container is resized around its children.
 */
async function arrangeView(view: ReturnType<typeof findView>, project: ArchProject, onlyContainer?: string): Promise<void> {
  const groupingIds = new Set(project.elements.filter((e) => e.type === 'GROUPING').map((e) => e.id));
  type Ctn = {
    id: string;
    node?: (typeof view.viewNodes)[number];
    spec?: NonNullable<typeof view.containers>[number];
  };
  const ctns: Ctn[] = [];
  const seen = new Set<string>();
  for (const spec of view.containers ?? []) {
    ctns.push({ id: spec.id, spec });
    seen.add(spec.id);
  }
  for (const node of view.viewNodes) {
    if (!groupingIds.has(node.elementId) || seen.has(node.elementId)) continue;
    ctns.push({ id: node.elementId, node });
    seen.add(node.elementId);
  }
  const rectOf = (c: Ctn) =>
    c.node
      ? { x: c.node.x, y: c.node.y, ...(() => { const d = defaultSizeOf(project, c.node!.elementId); return { w: c.node!.width ?? d.w, h: c.node!.height ?? d.h }; })() }
      : { x: c.spec!.x, y: c.spec!.y, w: c.spec!.width, h: c.spec!.height };
  const setOrigin = (c: Ctn, x: number, y: number) => {
    if (c.node) {
      c.node.x = x;
      c.node.y = y;
    } else if (c.spec) {
      c.spec.x = x;
      c.spec.y = y;
    }
  };
  const setSize = (c: Ctn, w: number, h: number) => {
    const width = Math.max(w, 1);
    const height = Math.max(h, 1);
    if (c.node) {
      c.node.width = width;
      c.node.height = height;
    } else if (c.spec) {
      c.spec.width = width;
      c.spec.height = height;
    }
  };
  const area = (c: Ctn) => {
    const r = rectOf(c);
    return r.w * r.h;
  };
  const centerIn = (x: number, y: number, w: number, h: number, c: Ctn) => {
    const r = rectOf(c);
    const cx = x + w / 2;
    const cy = y + h / 2;
    return cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h;
  };
  const parentOf = new Map<string, string | null>();
  for (const c of ctns) {
    const r = rectOf(c);
    let best: Ctn | null = null;
    for (const other of ctns) {
      if (other.id === c.id) continue;
      if (!centerIn(r.x, r.y, r.w, r.h, other)) continue;
      if (area(other) <= area(c)) continue;
      if (!best || area(other) < area(best)) best = other;
    }
    parentOf.set(c.id, best?.id ?? null);
  }
  const nodeParent = new Map<string, string | null>();
  for (const n of view.viewNodes) {
    if (groupingIds.has(n.elementId)) continue;
    const ds = defaultSizeOf(project, n.elementId);
    const w = n.width ?? ds.w;
    const h = n.height ?? ds.h;
    let best: Ctn | null = null;
    for (const c of ctns) {
      if (!centerIn(n.x, n.y, w, h, c)) continue;
      if (!best || area(c) < area(best)) best = c;
    }
    nodeParent.set(n.elementId, best?.id ?? null);
  }
  const relById = new Map(project.relations.map((r) => [r.id, r]));
  const edges = view.viewEdges.flatMap((ve) => {
    const rel = relById.get(ve.relationId);
    return rel ? [{ id: rel.id, source: rel.source, target: rel.target }] : [];
  });
  const childrenCtns = (id: string | null) => ctns.filter((c) => parentOf.get(c.id) === id);
  const childrenNodes = (id: string | null) =>
    view.viewNodes.filter((n) => !groupingIds.has(n.elementId) && nodeParent.get(n.elementId) === id);

  const shiftTree = (id: string, dx: number, dy: number): void => {
    if (dx === 0 && dy === 0) return;
    const c = ctns.find((item) => item.id === id);
    if (!c) return;
    const r = rectOf(c);
    setOrigin(c, r.x + dx, r.y + dy);
    for (const n of childrenNodes(id)) {
      n.x += dx;
      n.y += dy;
    }
    for (const child of childrenCtns(id)) shiftTree(child.id, dx, dy);
  };

  const layoutGroup = async (id: string | null): Promise<void> => {
    for (const child of childrenCtns(id)) await layoutGroup(child.id);
    if (id === null && onlyContainer) return;
    const nodes = childrenNodes(id);
    const nested = childrenCtns(id);
    if (nodes.length === 0 && nested.length === 0) return;
    const boxes = [
      ...nodes.map((n) => { const d = defaultSizeOf(project, n.elementId); return { id: n.elementId, width: n.width ?? d.w, height: n.height ?? d.h }; }),
      ...nested.map((c) => {
        const r = rectOf(c);
        return { id: c.id, width: r.w, height: r.h };
      }),
    ];
    const placed = await layoutBoxes(boxes, edges);
    const origin = id ? rectOf(ctns.find((c) => c.id === id)!) : { x: 0, y: 0, w: 0, h: 0 };
    const pad = id ? LAYOUT_PAD : 0;
    for (const n of nodes) {
      const p = placed.get(n.elementId) ?? { x: 0, y: 0 };
      n.x = origin.x + pad + p.x;
      n.y = origin.y + pad + p.y;
    }
    for (const c of nested) {
      const p = placed.get(c.id) ?? { x: 0, y: 0 };
      const r = rectOf(c);
      shiftTree(c.id, origin.x + pad + p.x - r.x, origin.y + pad + p.y - r.y);
    }
    if (id) {
      const host = ctns.find((c) => c.id === id)!;
      const r = rectOf(host);
      let maxR = r.x + pad;
      let maxB = r.y + pad;
      for (const n of nodes) {
        const dn = defaultSizeOf(project, n.elementId);
        maxR = Math.max(maxR, n.x + (n.width ?? dn.w));
        maxB = Math.max(maxB, n.y + (n.height ?? dn.h));
      }
      for (const c of nested) {
        const cr = rectOf(c);
        maxR = Math.max(maxR, cr.x + cr.w);
        maxB = Math.max(maxB, cr.y + cr.h);
      }
      setSize(host, Math.max(r.w, maxR - r.x + pad), Math.max(r.h, maxB - r.y + pad));
    }
  };

  if (onlyContainer) {
    if (!ctns.some((c) => c.id === onlyContainer)) return;
    await layoutGroup(onlyContainer);
    return;
  }
  await layoutGroup(null);
}

/**
 * Ensure every relation whose both endpoints are placed on the view has a
 * corresponding entry in `view.viewEdges` (idempotent: no duplicates).
 * Without this, `add_relation` + `place` operations leave `viewEdges` empty
 * and arrows never render in preview, render_png, or after accept.
 */
function syncViewEdges(project: ArchProject, view: ReturnType<typeof findView>): void {
  const placedIds = new Set(view.viewNodes.map((vn) => vn.elementId));
  const existingEdgeRelIds = new Set(view.viewEdges.map((ve) => ve.relationId));
  for (const rel of project.relations) {
    if (!placedIds.has(rel.source) || !placedIds.has(rel.target)) continue;
    if (existingEdgeRelIds.has(rel.id)) continue;
    view.viewEdges.push({ relationId: rel.id });
    existingEdgeRelIds.add(rel.id);
  }
}

/** Apply operations to a copy of the project (the preview). Returns the preview and one result per operation. */
export async function applyOperations(
  project: ArchProject,
  viewId: string | undefined,
  operations: ProposalOperation[],
): Promise<{ preview: ArchProject; results: OperationResult[] }> {
  const next: ArchProject = structuredClone(project);
  const view = findView(next, viewId);
  const tempIds = new Map<string, string>();
  const takenElements = new Set(next.elements.map((e) => e.id));
  const takenRelations = new Set(next.relations.map((r) => r.id));
  const results: OperationResult[] = [];

  const resolveRef = (ref: string): string => tempIds.get(ref) ?? ref;

  for (const op of operations) {
    switch (op.op) {
      case 'add_element': {
        const id = newId('el', op.tempId ?? `${op.name ?? 'element'}`, takenElements);
        const element: ArchElement = {
          id,
          type: op.type as ArchElement['type'],
          name: op.name!,
          ...(typeof op.description === 'string' ? { description: op.description } : {}),
        };
        // lw-chg-027: properties/tags/description from set must survive accept.
        Object.assign(element, op.set ?? {});
        if (Array.isArray(op.set?.memberIds)) element.memberIds = op.set.memberIds.map(resolveRef);
        next.elements.push(element);
        takenElements.add(id);
        if (op.tempId) tempIds.set(op.tempId, id);
        results.push({ ok: true, id });
        break;
      }
      case 'add_relation': {
        const id = newId('rel', op.tempId ?? `${op.source}-${op.target}`, takenRelations);
        const relation: ArchRelation = {
          id,
          type: op.type as ArchRelation['type'],
          source: resolveRef(op.source!),
          target: resolveRef(op.target!),
        };
        next.relations.push(relation);
        takenRelations.add(id);
        if (op.tempId) tempIds.set(op.tempId, id);
        results.push({ ok: true, id });
        break;
      }
      case 'update_element': {
        const id = resolveRef(op.ref!);
        const element = next.elements.find((e) => e.id === id);
        if (!element) throw new Error(`unknown element ref "${op.ref}"`);
        Object.assign(element, op.set ?? {});
        if (Array.isArray(op.set?.memberIds)) element.memberIds = op.set.memberIds.map(resolveRef);
        results.push({ ok: true, id });
        break;
      }
      case 'remove': {
        const id = resolveRef(op.ref!);
        const before = next.elements.length;
        next.elements = next.elements.filter((e) => e.id !== id);
        if (next.elements.length === before) {
          next.relations = next.relations.filter((r) => r.id !== id);
        } else {
          // Removing an element removes its relations and view projections.
          for (const group of next.elements) {
            if (group.memberIds) group.memberIds = group.memberIds.filter(member => member !== id);
          }
          const removed = new Set([id]);
          next.relations = next.relations.filter((r) => !removed.has(r.source) && !removed.has(r.target));
          for (const v of next.views) {
            v.viewNodes = v.viewNodes.filter((vn) => !removed.has(vn.elementId));
            const relIds = new Set(next.relations.map((r) => r.id));
            v.viewEdges = v.viewEdges.filter((ve) => relIds.has(ve.relationId));
          }
        }
        results.push({ ok: true, id });
        break;
      }
      case 'place': {
        const id = resolveRef(op.ref!);
        const gap = op.gap ?? 40;
        const self = defaultSizeOf(project, id);
        const nw = op.w ?? self.w;
        const nh = op.h ?? self.h;
        let x = op.x ?? 0;
        let y = op.y ?? 0;
        // lw-chg-011: strategy-based placement relative to an anchor.
        // The anchor may be a view container (view.containers[]) or a viewNode.
        // below, right, row and grid walk to the next free slot so a node is
        // not dropped on top of one that already sits there.
        if (op.strategy && op.anchor) {
          const anchorId = resolveRef(op.anchor);
          const anchorContainer = (view.containers ?? []).find((c) => c.id === anchorId);
          const anchorVn = view.viewNodes.find((n) => n.elementId === anchorId);
          const ax = anchorContainer?.x ?? anchorVn?.x ?? 0;
          const ay = anchorContainer?.y ?? anchorVn?.y ?? 0;
          const ad = anchorVn ? defaultSizeOf(project, anchorVn.elementId) : { w: PLACE_W, h: PLACE_H };
          const aw = anchorContainer?.width ?? anchorVn?.width ?? ad.w;
          const ah = anchorContainer?.height ?? anchorVn?.height ?? ad.h;
          const self = new Set([id]);
          if (anchorContainer || anchorVn) {
            switch (op.strategy) {
              case 'below': {
                const slot = firstFree(view.viewNodes, ax, ay + ah + gap, nw, nh, 0, nh + gap, self);
                x = slot.x;
                y = slot.y;
                break;
              }
              case 'right': {
                const slot = firstFree(view.viewNodes, ax + aw + gap, ay, nw, nh, nw + gap, 0, self);
                x = slot.x;
                y = slot.y;
                break;
              }
              case 'inside': {
                const pad = 24;
                let boxW = aw;
                let boxH = ah;
                const writeSize = (w: number, h: number) => {
                  boxW = w;
                  boxH = h;
                  if (anchorContainer) {
                    anchorContainer.width = w;
                    anchorContainer.height = h;
                  } else if (anchorVn) {
                    anchorVn.width = w;
                    anchorVn.height = h;
                  }
                };
                let slot = findInsideSlot(view.viewNodes, ax, ay, boxW, boxH, nw, nh, gap, pad, self);
                if (!slot) {
                  // No free slot fits. Enlarge the container until one does.
                  let slotY = ay + pad;
                  for (let i = 0; i < 40 && !slot; i++) {
                    writeSize(Math.max(boxW, pad + nw + pad), Math.max(boxH, slotY + nh + pad - ay));
                    if (!hitsAny(view.viewNodes, ax + pad, slotY, nw, nh, self)) {
                      slot = { x: ax + pad, y: slotY };
                    } else {
                      slotY += nh + gap;
                    }
                  }
                  if (!slot) {
                    writeSize(Math.max(boxW, pad * 2 + nw), Math.max(boxH, pad * 2 + nh));
                    slot = { x: ax + pad, y: ay + pad };
                  }
                }
                x = slot.x;
                y = slot.y;
                break;
              }
              case 'row': {
                const refs = (op.refs ?? []).map(resolveRef);
                let cursorX = ax;
                refs.forEach((r, i) => {
                  const rvn = view.viewNodes.find((n) => n.elementId === r);
                  const rd = rvn ? defaultSizeOf(project, rvn.elementId) : { w: PLACE_W, h: PLACE_H };
                  const rw = rvn?.width ?? rd.w;
                  const rh = rvn?.height ?? rd.h;
                  const ignore = new Set(refs.slice(i));
                  const slot = firstFree(view.viewNodes, i === 0 ? ax : cursorX, ay, rw, rh, rw + gap, 0, ignore);
                  if (rvn) {
                    rvn.x = slot.x;
                    rvn.y = slot.y;
                  }
                  if (r === id) {
                    x = slot.x;
                    y = slot.y;
                  }
                  cursorX = slot.x + rw + gap;
                });
                if (!refs.includes(id)) {
                  x = ax;
                  y = ay;
                }
                break;
              }
              case 'grid': {
                const refs = (op.refs ?? []).map(resolveRef);
                const cols = Math.max(1, Math.ceil(Math.sqrt(refs.length)));
                refs.forEach((r, i) => {
                  const rvn = view.viewNodes.find((n) => n.elementId === r);
                  const rd = rvn ? defaultSizeOf(project, rvn.elementId) : { w: PLACE_W, h: PLACE_H };
                  const rw = rvn?.width ?? rd.w;
                  const rh = rvn?.height ?? rd.h;
                  const idealX = ax + (i % cols) * (PLACE_W + gap);
                  const idealY = ay + Math.floor(i / cols) * (PLACE_H + gap);
                  const ignore = new Set(refs.slice(i));
                  const slot = firstFree(view.viewNodes, idealX, idealY, rw, rh, rw + gap, 0, ignore);
                  if (rvn) {
                    rvn.x = slot.x;
                    rvn.y = slot.y;
                  }
                  if (r === id) {
                    x = slot.x;
                    y = slot.y;
                  }
                });
                if (!refs.includes(id)) {
                  x = ax;
                  y = ay;
                }
                break;
              }
            }
          }
        }
        let vn = view.viewNodes.find((n) => n.elementId === id);
        if (!vn) {
          vn = { elementId: id, x, y };
          view.viewNodes.push(vn);
        }
        vn.x = x;
        vn.y = y;
        if (op.w !== undefined) vn.width = op.w;
        if (op.h !== undefined) vn.height = op.h;
        results.push({ ok: true, id });
        break;
      }
      case 'auto_layout': {
        // lw-chg-011: reuse the editor layout command, per container, inner
        // containers first, then resize each container around its children.
        await arrangeView(view, next, op.container);
        results.push({ ok: true });
        break;
      }
      // lw-chg-033 P4/E4: new view/composite operations.
      case 'update_view': {
        const targetView = findView(next, op.viewId);
        if (!targetView || targetView.id !== op.viewId) throw new Error(`unknown view "${op.viewId}"`);
        if (op.name !== undefined) targetView.name = op.name;
        if (op.description !== undefined) targetView.description = op.description;
        if (op.edgeRouting !== undefined) targetView.edgeRouting = op.edgeRouting;
        results.push({ ok: true, id: op.viewId });
        break;
      }
      case 'upsert_composite': {
        const containers = view.containers ?? [];
        const existing = containers.find((c) => c.id === op.id);
        const composite = {
          id: op.id!,
          label: op.label!,
          x: op.x!,
          y: op.y!,
          width: op.width!,
          height: op.height!,
          ...(op.refs ? { refs: op.refs.map(resolveRef) } : {}),
        };
        if (existing) {
          Object.assign(existing, composite);
        } else {
          if (!view.containers) view.containers = [];
          view.containers.push(composite as (typeof view.containers)[number]);
        }
        results.push({ ok: true, id: op.id });
        break;
      }
      case 'remove_composite': {
        if (!view.containers) throw new Error(`unknown composite "${op.id}"`);
        const before = view.containers.length;
        view.containers = view.containers.filter((c) => c.id !== op.id);
        if (view.containers.length === before) throw new Error(`unknown composite "${op.id}"`);
        results.push({ ok: true, id: op.id });
        break;
      }
    }
  }
  // Ensure viewEdges exist for all relations whose endpoints are placed on the view.
  for (const target of next.views) syncViewEdges(next, target);
  // The preview must pass the archjson schema.
  const preview = parseArchProjectValue(next);
  // lw-chg-011: run validateLayout on the preview and attach warnings to the
  // last result and to every place operation result that touched a node.
  const warnings = validateLayout(preview, viewId);
  // A warning is attached to the operation that last touched its ref, or to
  // none. The full list stays at the top level of canvas_act, not on every row.
  for (const w of warnings) {
    for (let i = results.length - 1; i >= 0; i--) {
      const row = results[i]!;
      if (row.ok && row.id === w.ref) {
        row.warnings = [...(row.warnings ?? []), w];
        break;
      }
    }
  }
  return { preview, results };
}

/**
 * Validate every operation; atomic: any failure reports all failing indexes
 * and no proposal may be created.
 */
/** lw-chg-027: shared set contract for add_element and update_element. */
function validateElementSet(set: unknown): { message: string; details?: Record<string, unknown> } | null {
  if (typeof set !== 'object' || set === null || Array.isArray(set)) return { message: 'set must be an object' };
  for (const key of Object.keys(set)) {
    if (!['name', 'description', 'documentation', 'tags', 'properties', 'memberIds'].includes(key)) {
      return { message: `field "${key}" cannot be updated` };
    }
  }
  const s = set as Record<string, unknown>;
  if ('memberIds' in s && (!Array.isArray(s.memberIds) || !s.memberIds.every(id => typeof id === 'string' && id))) {
    return { message: 'memberIds must contain element IDs' };
  }
  if ('name' in s && (typeof s.name !== 'string' || (s.name as string).trim().length === 0)) {
    return { message: 'name must be a non-empty string' };
  }
  // lw-chg-015 AC-2: registered property vocabularies are validated; unknown keys stay free.
  if ('properties' in s) {
    const regErr = validatePropertiesAgainstRegistry(s.properties);
    if (regErr) return { message: regErr.message, details: regErr.details };
  }
  return null;
}

export function validateOperations(
  project: ArchProject,
  viewId: string | undefined,
  operations: ProposalOperation[],
): ValidationOutcome {
  const tempIds = new Set<string>();
  const results: OperationResult[] = [];
  const errors: { index: number; message: string }[] = [];
  operations.forEach((op, index) => {
    const err = validateOperation(op, index, project, viewId, tempIds);
    if (err) {
      results.push({ ok: false, error: err.message });
      errors.push({ index, message: err.message, ...(err.details ? { details: err.details } : {}) });
    } else {
      results.push({ ok: true });
      if (op.tempId) tempIds.add(op.tempId);
    }
  });
  if (!errors.length && operations.some(op => op.set?.memberIds !== undefined)) {
    const elements = new Map(project.elements.map(e => [e.id, { ...e }]));
    let index = 0;
    operations.forEach((op, i) => {
      if (op.op === 'add_element') {
        const id = op.tempId ?? 'new:' + i;
        elements.set(id, { id, name: op.name!, type: op.type! });
      }
      if (op.op === 'remove') {
        elements.delete(op.ref!);
        for (const e of elements.values()) if (e.memberIds) e.memberIds = e.memberIds.filter(id => id !== op.ref);
      }
      if (!Array.isArray(op.set?.memberIds)) return;
      index = i;
      const e = elements.get(op.ref ?? op.tempId ?? 'new:' + i);
      if (e) e.memberIds = op.set.memberIds;
    });
    const error = groupingError([...elements.values()]);
    if (error) {
      const message = error.code + ': ' + error.id;
      errors.push({ index, message, ...{ details: error } });
      results[index] = { ok: false, error: message };
    }
  }
  // Second pass for refs that point at tempIds created by failing ops is not
  // needed: a failing op leaves its tempId unregistered, so later ops that
  // reference it fail too, which is the intended atomic semantics.
  return errors.length > 0 ? { ok: false, results, errors } : { ok: true, results };
}

/** Validate the caller-supplied provenance fields (AC-7). Returns an error message or null. */
export function validateProvenance(input: {
  source?: { kind?: unknown; confidence?: unknown };
  operations?: ProposalOperation[];
}): string | null {
  const kind = input.source?.kind;
  if (typeof kind !== 'string' || !SOURCE_KINDS.includes(kind as SourceKind)) {
    return `source.kind must be one of ${SOURCE_KINDS.join(', ')}`;
  }
  if (kind === 'collector') {
    const c = input.source?.confidence;
    if (typeof c !== 'number' || !Number.isFinite(c) || c < 0 || c > 1) {
      return 'confidence is required for source.kind "collector" and must be between 0 and 1';
    }
  }
  for (const [i, op] of (input.operations ?? []).entries()) {
    if (op.confidence !== undefined) {
      if (typeof op.confidence !== 'number' || !Number.isFinite(op.confidence) || op.confidence < 0 || op.confidence > 1) {
        return `operation ${i}: confidence must be between 0 and 1`;
      }
    }
    for (const [j, ev] of (op.evidence ?? []).entries()) {
      if (typeof ev.kind !== 'string' || ev.kind.length === 0) return `operation ${i}: evidence ${j} needs a kind`;
      if (typeof ev.ref !== 'string' || ev.ref.length === 0) return `operation ${i}: evidence ${j} needs a ref`;
    }
  }
  return null;
}

export type { EvidenceItem };
