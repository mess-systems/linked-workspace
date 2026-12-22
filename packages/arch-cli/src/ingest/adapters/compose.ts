// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-11, AC-13): Docker Compose ingest adapter.
 *
 * AC-13 consolidation: this adapter is the single Compose parsing path.
 * It delegates YAML parsing to composeToArchProject from
 * @linked-workspace/arch-import (the one canonical Compose parser), then
 * converts the resulting ArchProject into IngestResult candidates.
 * import-compose.ts delegates back to this adapter, so no duplicate
 * Compose parser exists anywhere in the repo.
 *
 * Emits container.* / service.* resourceAttrs, docker externalRefs, evidence[].
 * Secret values in environment blocks are never copied (AC-12): the
 * canonical parser already excludes environment values from properties.
 */
import { readFile } from 'node:fs/promises';
import { composeToArchProject, type ComposeImportOptions } from '@linked-workspace/arch-import';
import type { ArchProject } from '@linked-workspace/arch-core';
import type { IngestAdapter, IngestResult, CandidateElement, CandidateRelation } from '../adapter.js';

/**
 * Compose adapter with two entry points over one canonical parser:
 * - read()        → IngestResult (for the ingest pipeline / drift detection)
 * - readProject() → ArchProject  (for import-compose.ts direct import)
 *
 * Both delegate to composeToArchProject from @linked-workspace/arch-import,
 * the single Compose YAML parser in the repo (AC-13: no duplicate parser).
 */
export const composeAdapter: IngestAdapter & {
  readProject(inputPath: string, opts?: ComposeImportOptions): Promise<ArchProject>;
} = {
  name: 'compose',

  async readProject(inputPath: string, opts?: ComposeImportOptions): Promise<ArchProject> {
    const raw = await readFile(inputPath, 'utf8');
    return composeToArchProject(raw, opts ?? { name: 'compose-import' });
  },

  async read(inputPath: string): Promise<IngestResult> {
    // Single canonical Compose parser (AC-13): arch-import is the only
    // place that parses docker-compose YAML.
    const project = await this.readProject(inputPath, { name: 'ingest' });
    const now = new Date().toISOString();
    const elements: CandidateElement[] = [];
    const relations: CandidateRelation[] = [];

    // Map ArchProject element ids to candidate stableIds for relation wiring.
    const idToStable = new Map<string, string>();

    for (const el of project.elements) {
      const stableId = `compose-${el.id}`;
      idToStable.set(el.id, stableId);
      const image = el.properties?.['docker:image'];
      elements.push({
        stableId,
        type: el.type,
        name: el.name,
        ...(el.description ? { description: el.description } : {}),
        resourceAttrs: {
          'service.name': el.name,
          ...(image ? { 'container.image.name': image } : {}),
        },
        externalRefs: [
          { type: 'docker', title: `Compose service ${el.name}`, url: `file://${inputPath}#${el.name}` },
        ],
        evidence: [
          { source: 'compose', artifact: inputPath, observedAt: now, generatedBy: 'compose-adapter' },
        ],
      });
    }

    for (const rel of project.relations) {
      const sourceStableId = idToStable.get(rel.source);
      const targetStableId = idToStable.get(rel.target);
      if (!sourceStableId || !targetStableId) continue;
      relations.push({
        stableId: `compose-${rel.id}`,
        type: rel.type,
        sourceStableId,
        targetStableId,
        ...(rel.label ? { label: rel.label } : {}),
        evidence: [
          { source: 'compose', artifact: inputPath, observedAt: now, generatedBy: 'compose-adapter' },
        ],
      });
    }

    return { elements, relations };
  },
};
