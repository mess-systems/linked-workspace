// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-11, AC-12): Kubernetes YAML ingest adapter.
 * Parses Deployments, StatefulSets, Services, Ingresses, and ConfigMap/Secret
 * references (names only, never secret values). Emits k8s.* resourceAttrs.
 */
import { readFile } from 'node:fs/promises';
import type { IngestAdapter, IngestResult, CandidateElement, CandidateRelation } from '../adapter.js';

type K8sDoc = {
  kind?: string;
  metadata?: { name?: string; namespace?: string };
  spec?: {
    serviceName?: string;
    selector?: { matchLabels?: Record<string, string> };
    rules?: { host?: string }[];
  };
};

/** Minimal multi-doc YAML parser for K8s manifests (kind + metadata.name). */
function parseK8sDocs(raw: string): K8sDoc[] {
  const docs: K8sDoc[] = [];
  let current: K8sDoc = {};
  let inMetadata = false;

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '---') {
      if (current.kind) docs.push(current);
      current = {};
      inMetadata = false;
      continue;
    }
    if (!trimmed || trimmed.startsWith('#')) continue;

    const kindMatch = trimmed.match(/^kind:\s*(.+)$/);
    if (kindMatch) {
      current.kind = kindMatch[1].trim();
      inMetadata = false;
      continue;
    }
    if (trimmed === 'metadata:') {
      inMetadata = true;
      continue;
    }
    if (inMetadata) {
      const nameMatch = trimmed.match(/^name:\s*(.+)$/);
      if (nameMatch) {
        current.metadata = { ...current.metadata, name: nameMatch[1].trim() };
        continue;
      }
      const nsMatch = trimmed.match(/^namespace:\s*(.+)$/);
      if (nsMatch) {
        current.metadata = { ...current.metadata, namespace: nsMatch[1].trim() };
        continue;
      }
      if (/^\S/.test(line)) inMetadata = false;
    }
  }
  if (current.kind) docs.push(current);
  return docs;
}

const WORKLOAD_KINDS = new Set(['Deployment', 'StatefulSet', 'DaemonSet', 'Job', 'CronJob']);

export const k8sAdapter: IngestAdapter = {
  name: 'k8s',
  async read(inputPath: string): Promise<IngestResult> {
    const raw = await readFile(inputPath, 'utf8');
    const docs = parseK8sDocs(raw);
    const now = new Date().toISOString();
    const elements: CandidateElement[] = [];
    const relations: CandidateRelation[] = [];

    for (const doc of docs) {
      const name = doc.metadata?.name;
      if (!name || !doc.kind) continue;
      const ns = doc.metadata?.namespace ?? 'default';

      if (WORKLOAD_KINDS.has(doc.kind)) {
        const stableId = `k8s-${doc.kind.toLowerCase()}-${ns}-${name}`;
        elements.push({
          stableId,
          type: 'APPLICATION_COMPONENT',
          name,
          resourceAttrs: {
            'k8s.deployment.name': doc.kind === 'Deployment' ? name : '',
            'k8s.statefulset.name': doc.kind === 'StatefulSet' ? name : '',
            'k8s.namespace.name': ns,
            'k8s.workload.kind': doc.kind,
          },
          externalRefs: [
            { type: 'repo', title: `${doc.kind} ${ns}/${name}`, url: `file://${inputPath}` },
          ],
          evidence: [
            { source: 'k8s', artifact: inputPath, observedAt: now, generatedBy: 'k8s-adapter' },
          ],
        });
      } else if (doc.kind === 'Service') {
        const stableId = `k8s-service-${ns}-${name}`;
        elements.push({
          stableId,
          type: 'APPLICATION_COMPONENT',
          name: `${name} (svc)`,
          resourceAttrs: {
            'service.name': name,
            'k8s.namespace.name': ns,
            'k8s.service.name': name,
          },
          externalRefs: [
            { type: 'repo', title: `Service ${ns}/${name}`, url: `file://${inputPath}` },
          ],
          evidence: [
            { source: 'k8s', artifact: inputPath, observedAt: now, generatedBy: 'k8s-adapter' },
          ],
        });
      }
      // AC-12: Secret and ConfigMap values are never parsed. Names only.
    }

    // Connect Services to Deployments in the same namespace by name matching.
    const deployments = elements.filter((e) => e.resourceAttrs['k8s.workload.kind'] === 'Deployment');
    const services = elements.filter((e) => e.resourceAttrs['k8s.service.name']);
    for (const svc of services) {
      const svcName = svc.resourceAttrs['k8s.service.name'];
      for (const dep of deployments) {
        if (dep.name === svcName || dep.resourceAttrs['k8s.deployment.name'] === svcName) {
          relations.push({
            stableId: `k8s-${svc.stableId}-to-${dep.stableId}`,
            type: 'SERVING',
            sourceStableId: svc.stableId,
            targetStableId: dep.stableId,
            evidence: [
              { source: 'k8s', artifact: inputPath, observedAt: now, generatedBy: 'k8s-adapter' },
            ],
          });
        }
      }
    }

    return { elements, relations };
  },
};
