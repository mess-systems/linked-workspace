// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Relation chain and lineage (LW-FR-DAT-004, LW-FR-DAT-006).
 *
 * DAT-004: for an element, list incoming and outgoing relations with the
 * other endpoint. DAT-006: an element may carry an external dataset key in
 * `properties`; the lineage export includes it next to the element id.
 */
import type { ArchProject } from '@linked-workspace/arch-core';

export type RelationChainEntry = {
  relationId: string;
  type: string;
  direction: 'in' | 'out';
  otherElementId: string;
  otherElementName: string;
};

export function relationChain(project: ArchProject, elementId: string): RelationChainEntry[] {
  const nameById = new Map(project.elements.map((e) => [e.id, e.name]));
  const out: RelationChainEntry[] = [];
  for (const r of project.relations) {
    if (r.source === elementId) {
      out.push({
        relationId: r.id,
        type: r.type,
        direction: 'out',
        otherElementId: r.target,
        otherElementName: nameById.get(r.target) ?? r.target,
      });
    } else if (r.target === elementId) {
      out.push({
        relationId: r.id,
        type: r.type,
        direction: 'in',
        otherElementId: r.source,
        otherElementName: nameById.get(r.source) ?? r.source,
      });
    }
  }
  return out;
}

export type LineageEntry = {
  elementId: string;
  externalDatasetKey?: string;
};

/** LW-FR-DAT-006: collect external dataset keys from element properties. */
export function lineageExport(project: ArchProject): LineageEntry[] {
  return project.elements.map((e) => ({
    elementId: e.id,
    externalDatasetKey: e.properties?.['openmetadata:dataset'] ?? e.properties?.['external:dataset'],
  }));
}
