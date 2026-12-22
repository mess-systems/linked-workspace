// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Semantic fingerprint for lw-chg-032 P0 (ADR-022 step 0).
 *
 * Extracts only the L0 semantic parts of an ArchProject (elements, relations,
 * time-layer deltas) and serialises them deterministically. Presentation (L2)
 * and layout (L1) data is excluded, so the fingerprint is byte-equal before
 * and after any pure-move refactoring that touches only presentation or layout.
 *
 * Test title convention: [lw-chg-032-canvas-edges-palette-presentation/AC-n]
 */
import type { ArchProject } from '../arch-project.js';

/** Deterministic JSON: sorted keys, no whitespace. */
function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts = keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`);
  return `{${parts.join(',')}}`;
}

/**
 * Extract the L0 semantic fingerprint of a project.
 * Includes: name, elements, relations, timeLayers (id, label, orderIndex, deltas).
 * Excludes: views, presentationDefaults, aspectPresentation, viewPatches, all layout/styling.
 */
export function semanticFingerprint(project: ArchProject): string {
  const semantic = {
    name: project.name,
    elements: project.elements,
    relations: project.relations,
    timeLayers: (project.timeLayers ?? []).map((tl) => ({
      id: tl.id,
      label: tl.label,
      orderIndex: tl.orderIndex,
      elementDeltas: tl.elementDeltas,
      relationDeltas: tl.relationDeltas,
    })),
  };
  return stableStringify(semantic);
}
