// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Quality report (LW-FR-DAT-003): lists elements without description and
 * elements whose type is absent from the active catalog. Broken references
 * are rejected by LW-FR-MDL-003 before this report runs.
 */
import type { ArchProject } from '@linked-workspace/arch-core';
import { ARCH_ELEMENT_SEMANTICS } from '@linked-workspace/arch-core';

export type QualityReport = {
  missingDescription: string[];
  unknownType: string[];
};

const KNOWN_TYPES = new Set(Object.keys(ARCH_ELEMENT_SEMANTICS));

export function qualityReport(project: ArchProject): QualityReport {
  const missingDescription: string[] = [];
  const unknownType: string[] = [];
  for (const el of project.elements) {
    if (!el.description || el.description.trim().length === 0) {
      missingDescription.push(el.id);
    }
    if (!KNOWN_TYPES.has(el.type)) {
      unknownType.push(el.id);
    }
  }
  return { missingDescription, unknownType };
}
