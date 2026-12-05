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

export const CANVAS_OPERATIONS = ['add_element', 'update_element', 'add_relation', 'remove', 'place'] as const;
export type CanvasOperationName = (typeof CANVAS_OPERATIONS)[number];

export const SOURCE_KINDS = ['agent', 'collector', 'import', 'human'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const EVIDENCE_KINDS = ['trace', 'k8s-event', 'sso-client', 'repo-file', 'requirement', 'manual'] as const;

export type OperationResult = { ok: boolean; id?: string; error?: string };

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
      if (!isFiniteNumber(op.x) || !isFiniteNumber(op.y)) return fail('x and y are required numbers');
      if (op.w !== undefined && (!isFiniteNumber(op.w) || op.w <= 0)) return fail('w must be a positive number');
      if (op.h !== undefined && (!isFiniteNumber(op.h) || op.h <= 0)) return fail('h must be a positive number');
      void viewId;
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
        let vn = view.viewNodes.find((n) => n.elementId === id);
        if (!vn) {
          vn = { elementId: id, x: op.x!, y: op.y! };
          view.viewNodes.push(vn);
        }
        vn.x = op.x!;
        vn.y = op.y!;
        if (op.w !== undefined) vn.width = op.w;
        if (op.h !== undefined) vn.height = op.h;
        results.push({ ok: true, id });
        break;
      }
    }
  }
  // The preview must pass the archjson schema.
  return { preview: parseArchProjectValue(next), results };
}

/**
 * Validate every operation; atomic — any failure reports all failing indexes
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
  // reference it fail too — which is the intended atomic semantics.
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
