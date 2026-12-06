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
  findView,
  parseArchProjectValue,
  type ArchElement,
  type ArchProject,
  type ArchRelation,
} from '@linked-workspace/arch-core';
import type { EvidenceItem, ProposalOperation } from './proposals.js';
import { validateLayout } from './layout-validation.js';

export const CANVAS_OPERATIONS = ['add_element', 'update_element', 'add_relation', 'remove', 'place', 'auto_layout'] as const;
export type CanvasOperationName = (typeof CANVAS_OPERATIONS)[number];

export type OperationResult = { ok: boolean; id?: string; error?: string; warnings?: { code: string; ref: string; message: string }[] };

export const SOURCE_KINDS = ['agent', 'collector', 'import', 'human'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const EVIDENCE_KINDS = ['trace', 'k8s-event', 'sso-client', 'repo-file', 'requirement', 'manual'] as const;

export type ValidationOutcome =
  | { ok: true; results: OperationResult[] }
  | { ok: false; results: OperationResult[]; errors: { index: number; message: string }[] };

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
): string | null {
  const fail = (msg: string): string => `operation ${index}: ${msg}`;
  switch (op.op) {
    case 'add_element': {
      if (typeof op.type !== 'string' || !catalogTypes.elements.includes(op.type)) {
        return fail(`type "${op.type ?? ''}" is not in the catalog`);
      }
      if (typeof op.name !== 'string' || op.name.trim().length === 0) return fail('name is required');
      if (op.tempId !== undefined && (typeof op.tempId !== 'string' || !/^[A-Za-z0-9._-]+$/.test(op.tempId))) {
        return fail('tempId is invalid');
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
      if (typeof op.set !== 'object' || op.set === null || Array.isArray(op.set)) return fail('set must be an object');
      for (const key of Object.keys(op.set)) {
        if (!['name', 'description', 'documentation', 'tags', 'properties'].includes(key)) {
          return fail(`field "${key}" cannot be updated`);
        }
      }
      if ('name' in op.set && (typeof op.set.name !== 'string' || (op.set.name as string).trim().length === 0)) {
        return fail('name must be a non-empty string');
      }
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
      if (op.container !== undefined && typeof op.container !== 'string') return fail('container must be a string');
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

/** Apply operations to a copy of the project (the preview). Returns the preview and one result per operation. */
export function applyOperations(
  project: ArchProject,
  viewId: string | undefined,
  operations: ProposalOperation[],
): { preview: ArchProject; results: OperationResult[] } {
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
        let x = op.x ?? 0;
        let y = op.y ?? 0;
        // lw-chg-011: strategy-based placement relative to an anchor.
        // The anchor may be a view container (view.containers[]) or a viewNode.
        if (op.strategy && op.anchor) {
          const anchorContainer = (view.containers ?? []).find((c) => c.id === resolveRef(op.anchor!));
          const anchorVn = view.viewNodes.find((n) => n.elementId === resolveRef(op.anchor!));
          const ax = anchorContainer?.x ?? anchorVn?.x ?? 0;
          const ay = anchorContainer?.y ?? anchorVn?.y ?? 0;
          const aw = anchorContainer?.width ?? anchorVn?.width ?? 160;
          const ah = anchorContainer?.height ?? anchorVn?.height ?? 64;
          if (anchorContainer || anchorVn) {
            switch (op.strategy) {
              case 'below':
                x = ax;
                y = ay + ah + gap;
                break;
              case 'right':
                x = ax + aw + gap;
                y = ay;
                break;
              case 'inside': {
                const pad = 24;
                // First free slot: scan a simple grid inside the anchor,
                // checking overlap with the candidate (cx, cy), not x, y.
                let placed = false;
                for (let row = 0; row < 10 && !placed; row++) {
                  for (let col = 0; col < 10 && !placed; col++) {
                    const cx = ax + pad + col * (160 + gap);
                    const cy = ay + pad + row * (64 + gap);
                    if (cx + 160 > ax + aw - pad || cy + 64 > ay + ah - pad) continue;
                    const overlaps = view.viewNodes.some((n) => {
                      if (n.elementId === id) return false;
                      const nw = n.width ?? 160;
                      const nh = n.height ?? 64;
                      return cx < n.x + nw && cx + 160 > n.x && cy < n.y + nh && cy + 64 > n.y;
                    });
                    if (!overlaps) {
                      x = cx;
                      y = cy;
                      placed = true;
                    }
                  }
                }
                break;
              }
              case 'row': {
                const refs = (op.refs ?? []).map(resolveRef);
                // The ref node is the first in the row when it is in refs;
                // otherwise it is placed at the anchor position.
                const refIdx = refs.indexOf(id);
                refs.forEach((r, i) => {
                  const rvn = view.viewNodes.find((n) => n.elementId === r);
                  if (rvn) {
                    rvn.x = ax + i * (160 + gap);
                    rvn.y = ay;
                  }
                });
                if (refIdx >= 0) {
                  x = ax + refIdx * (160 + gap);
                  y = ay;
                } else {
                  x = ax;
                  y = ay;
                }
                break;
              }
              case 'grid': {
                const refs = (op.refs ?? []).map(resolveRef);
                const cols = Math.ceil(Math.sqrt(refs.length));
                const refIdx = refs.indexOf(id);
                refs.forEach((r, i) => {
                  const rvn = view.viewNodes.find((n) => n.elementId === r);
                  if (rvn) {
                    rvn.x = ax + (i % cols) * (160 + gap);
                    rvn.y = ay + Math.floor(i / cols) * (64 + gap);
                  }
                });
                if (refIdx >= 0) {
                  x = ax + (refIdx % cols) * (160 + gap);
                  y = ay + Math.floor(refIdx / cols) * (64 + gap);
                } else {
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
        // lw-chg-011: auto layout using the real view container model
        // (view.containers[]), not a type heuristic. Top-level nodes are
        // arranged in a grid; nodes inside a container stay inside it.
        const gap = 40;
        const nodes = view.viewNodes;
        const containers = (view.containers ?? []).map((c) => ({ ...c }));
        // Assign each node to a container if its center is inside one.
        const inside = new Map<string, string>(); // elementId -> containerId
        for (const c of containers) {
          for (const n of nodes) {
            const cx = n.x + (n.width ?? 160) / 2;
            const cy = n.y + (n.height ?? 64) / 2;
            if (cx > c.x && cx < c.x + c.width && cy > c.y && cy < c.y + c.height) {
              inside.set(n.elementId, c.id);
            }
          }
        }
        // Top-level nodes (not inside any container) in a grid.
        const topLevel = nodes.filter((n) => !inside.has(n.elementId));
        topLevel.forEach((n, i) => {
          const cols = Math.max(1, Math.ceil(Math.sqrt(topLevel.length)));
          n.x = (i % cols) * (160 + gap);
          n.y = Math.floor(i / cols) * (64 + gap);
        });
        // Nodes inside each container: grid within the container bounds.
        for (const c of containers) {
          const children = nodes.filter((n) => inside.get(n.elementId) === c.id);
          children.forEach((n, i) => {
            const cols = Math.max(1, Math.ceil(Math.sqrt(children.length)));
            n.x = c.x + 24 + (i % cols) * (160 + gap);
            n.y = c.y + 24 + Math.floor(i / cols) * (64 + gap);
          });
          // Resize container to fit children.
          if (children.length > 0) {
            const minX = Math.min(...children.map((n) => n.x));
            const minY = Math.min(...children.map((n) => n.y));
            const maxX = Math.max(...children.map((n) => n.x + (n.width ?? 160)));
            const maxY = Math.max(...children.map((n) => n.y + (n.height ?? 64)));
            c.x = minX - 24;
            c.y = minY - 24;
            c.width = Math.max(200, maxX - minX + 48);
            c.height = Math.max(100, maxY - minY + 48);
          }
        }
        // Write resized containers back to the view.
        view.containers = containers;
        results.push({ ok: true });
        break;
      }
    }
  }
  // The preview must pass the archjson schema.
  const preview = parseArchProjectValue(next);
  // lw-chg-011: run validateLayout on the preview and attach warnings to the
  // last result and to every place operation result that touched a node.
  const warnings = validateLayout(preview, viewId);
  if (warnings.length > 0) {
    for (const r of results) {
      if (r.ok && !r.warnings) r.warnings = warnings.filter((w) => w.ref === r.id);
    }
    const last = results[results.length - 1];
    if (last && last.ok) last.warnings = warnings;
  }
  return { preview, results };
}

/**
 * Validate every operation; atomic: any failure reports all failing indexes
 * and no proposal may be created.
 */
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
      results.push({ ok: false, error: err });
      errors.push({ index, message: err });
    } else {
      results.push({ ok: true });
      if (op.tempId) tempIds.add(op.tempId);
    }
  });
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
