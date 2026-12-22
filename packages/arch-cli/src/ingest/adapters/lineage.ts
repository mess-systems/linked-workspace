// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-11): OpenLineage / OpenMetadata lineage adapter.
 * Maps data assets (Table/Topic/Dataset) and lineage (Job inputs/outputs)
 * to L0 nodes/relations. Emits openmetadata externalRefs and evidence[].
 */
import { readFile } from 'node:fs/promises';
import type { IngestAdapter, IngestResult, CandidateElement, CandidateRelation } from '../adapter.js';

type LineageDataset = {
  namespace?: string;
  name?: string;
  facets?: { dataSource?: { uri?: string } };
};

type LineageJob = {
  namespace?: string;
  name?: string;
  inputs?: LineageDataset[];
  outputs?: LineageDataset[];
};

type LineageEvent = {
  eventType?: string;
  job?: LineageJob;
  inputs?: LineageDataset[];
  outputs?: LineageDataset[];
};

function datasetFqn(ds: LineageDataset): string {
  return `${ds.namespace ?? 'default'}.${ds.name ?? 'unknown'}`;
}

export const lineageAdapter: IngestAdapter = {
  name: 'lineage',
  async read(inputPath: string): Promise<IngestResult> {
    const raw = await readFile(inputPath, 'utf8');
    const now = new Date().toISOString();
    const elements: CandidateElement[] = [];
    const relations: CandidateRelation[] = [];
    const seen = new Set<string>();

    let events: LineageEvent[] = [];
    try {
      const parsed = JSON.parse(raw) as LineageEvent | LineageEvent[];
      events = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return { elements: [], relations: [] };
    }

    const addDataset = (ds: LineageDataset): string => {
      const fqn = datasetFqn(ds);
      const stableId = `lineage-${fqn.replace(/[^A-Za-z0-9._-]/g, '-')}`;
      if (!seen.has(stableId)) {
        seen.add(stableId);
        elements.push({
          stableId,
          type: 'DATA_OBJECT',
          name: fqn,
          resourceAttrs: {
            'service.name': fqn,
            'data.namespace': ds.namespace ?? 'default',
            'data.name': ds.name ?? 'unknown',
          },
          externalRefs: [
            {
              type: 'openmetadata',
              title: `Dataset ${fqn}`,
              url: ds.facets?.dataSource?.uri ?? `file://${inputPath}`,
            },
          ],
          evidence: [
            { source: 'openlineage', artifact: inputPath, observedAt: now, generatedBy: 'lineage-adapter' },
          ],
        });
      }
      return stableId;
    };

    for (const event of events) {
      const job = event.job;
      const jobName = job?.name ?? 'unknown-job';
      const jobStableId = `lineage-job-${jobName.replace(/[^A-Za-z0-9._-]/g, '-')}`;

      if (!seen.has(jobStableId)) {
        seen.add(jobStableId);
        elements.push({
          stableId: jobStableId,
          type: 'APPLICATION_COMPONENT',
          name: jobName,
          resourceAttrs: { 'service.name': jobName },
          externalRefs: [
            { type: 'openmetadata', title: `Job ${jobName}`, url: `file://${inputPath}` },
          ],
          evidence: [
            { source: 'openlineage', artifact: inputPath, observedAt: now, generatedBy: 'lineage-adapter' },
          ],
        });
      }

      for (const input of event.inputs ?? job?.inputs ?? []) {
        const dsId = addDataset(input);
        relations.push({
          stableId: `lineage-${dsId}-reads-${jobStableId}`,
          type: 'FLOW',
          sourceStableId: dsId,
          targetStableId: jobStableId,
          label: 'reads',
          evidence: [
            { source: 'openlineage', artifact: inputPath, observedAt: now, generatedBy: 'lineage-adapter' },
          ],
        });
      }
      for (const output of event.outputs ?? job?.outputs ?? []) {
        const dsId = addDataset(output);
        relations.push({
          stableId: `lineage-${jobStableId}-writes-${dsId}`,
          type: 'FLOW',
          sourceStableId: jobStableId,
          targetStableId: dsId,
          label: 'writes',
          evidence: [
            { source: 'openlineage', artifact: inputPath, observedAt: now, generatedBy: 'lineage-adapter' },
          ],
        });
      }
    }

    return { elements, relations };
  },
};
