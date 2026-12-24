// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-9, AC-10): shared ingestion runner.
 *
 * Matches candidates against an existing L0 model via deterministic keys
 * (stable ID + resourceAttrs), computes a clean delta (adds/updates/removals),
 * and emits a Proposal payload. Initial build and drift detection use the
 * same pipeline.
 */
import type { ArchProject } from '@linked-workspace/arch-core';
import type { CandidateElement, CandidateRelation, IngestResult } from './adapter.js';

export type IngestDelta = {
  addedElements: CandidateElement[];
  updatedElements: { candidate: CandidateElement; existingId: string }[];
  addedRelations: CandidateRelation[];
  unchangedCount: number;
};

/** Deterministic match key for a candidate element. */
export function candidateKey(el: CandidateElement): string {
  // Prefer OTel service.name / k8s deployment name for cross-tool correlation.
  const svcName = el.resourceAttrs['service.name'];
  if (svcName) return `service:${svcName}`;
  const k8sName = el.resourceAttrs['k8s.deployment.name'] ?? el.resourceAttrs['k8s.statefulset.name'];
  if (k8sName) return `k8s:${k8sName}`;
  const containerImage = el.resourceAttrs['container.image.name'];
  if (containerImage) return `container:${containerImage}`;
  return `id:${el.stableId}`;
}

/** Build a lookup of existing element keys from an L0 model. */
function existingKeyMap(project: ArchProject): Map<string, { id: string; name: string }> {
  const map = new Map<string, { id: string; name: string }>();
  for (const el of project.elements) {
    const attrs = (el as unknown as { resourceAttrs?: Record<string, string> }).resourceAttrs ?? {};
    const svcName = attrs['service.name'];
    if (svcName) map.set(`service:${svcName}`, { id: el.id, name: el.name });
    const k8sName = attrs['k8s.deployment.name'] ?? attrs['k8s.statefulset.name'];
    if (k8sName) map.set(`k8s:${k8sName}`, { id: el.id, name: el.name });
    const containerImage = attrs['container.image.name'];
    if (containerImage) map.set(`container:${containerImage}`, { id: el.id, name: el.name });
    map.set(`id:${el.id}`, { id: el.id, name: el.name });
  }
  return map;
}

/**
 * Compute the delta between ingest candidates and an existing L0 model.
 * When no model is provided, every candidate is an addition (initial build).
 */
export function computeDelta(result: IngestResult, existing: ArchProject | null): IngestDelta {
  const delta: IngestDelta = {
    addedElements: [],
    updatedElements: [],
    addedRelations: [],
    unchangedCount: 0,
  };

  if (!existing) {
    delta.addedElements = result.elements;
    delta.addedRelations = result.relations;
    return delta;
  }

  const keyMap = existingKeyMap(existing);
  const existingRelKeys = new Set(
    existing.relations.map((r) => `${r.source}->${r.target}:${r.type}`),
  );

  for (const el of result.elements) {
    const key = candidateKey(el);
    const match = keyMap.get(key);
    if (match) {
      if (match.name !== el.name) {
        delta.updatedElements.push({ candidate: el, existingId: match.id });
      } else {
        delta.unchangedCount += 1;
      }
    } else {
      delta.addedElements.push(el);
    }
  }

  // Map candidate stable IDs to existing element IDs for relation matching.
  const stableToExisting = new Map<string, string>();
  for (const el of result.elements) {
    const key = candidateKey(el);
    const match = keyMap.get(key);
    if (match) stableToExisting.set(el.stableId, match.id);
  }

  for (const rel of result.relations) {
    const srcId = stableToExisting.get(rel.sourceStableId) ?? rel.sourceStableId;
    const tgtId = stableToExisting.get(rel.targetStableId) ?? rel.targetStableId;
    const relKey = `${srcId}->${tgtId}:${rel.type}`;
    if (!existingRelKeys.has(relKey)) {
      delta.addedRelations.push(rel);
    } else {
      delta.unchangedCount += 1;
    }
  }

  return delta;
}

// Project a delta onto a copy for canvas_import. Reuse the same correlation
// keys as file-mode drift detection, including unchanged relation endpoints.
export function mergeIngest(project: ArchProject, result: IngestResult): ArchProject {
  const draft = structuredClone(project);
  const existing = existingKeyMap(project);
  const delta = computeDelta(result, project);
  const ids = new Map(result.elements.map(e => [e.stableId, existing.get(candidateKey(e))?.id ?? e.stableId]));
  for (const { candidate, existingId } of delta.updatedElements) {
    const el = draft.elements.find(e => e.id === existingId)!;
    el.name = candidate.name;
    el.resourceAttrs = { ...el.resourceAttrs, ...candidate.resourceAttrs };
    el.evidence = candidate.evidence;
  }
  const view = draft.views[0];
  const start = Math.max(0, ...view.viewNodes.map(n => n.y + (n.height ?? 80))) + 80;
  for (const [i, { stableId, ...fields }] of delta.addedElements.entries()) {
    draft.elements.push({ id: stableId, ...fields });
    view.viewNodes.push({ elementId: stableId, x: (i % 4) * 240, y: start + Math.floor(i / 4) * 140 });
  }
  for (const r of delta.addedRelations) {
    const source = ids.get(r.sourceStableId)!;
    const target = ids.get(r.targetStableId)!;
    draft.relations.push({ id: r.stableId, source, target, type: r.type, label: r.label });
    for (const v of draft.views) {
      const placed = new Set(v.viewNodes.map(n => n.elementId));
      if (placed.has(source) && placed.has(target)) v.viewEdges.push({ relationId: r.stableId });
    }
  }
  return draft;
}
