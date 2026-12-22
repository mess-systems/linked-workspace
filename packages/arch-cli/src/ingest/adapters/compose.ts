// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-11, AC-13): Docker Compose ingest adapter.
 * Refactored from import-compose.ts onto the IngestAdapter contract.
 * Emits container.* / service.* resourceAttrs, docker externalRefs, evidence[].
 * Secret values in environment blocks are never copied (AC-12).
 */
import { readFile } from 'node:fs/promises';
import type { IngestAdapter, IngestResult, CandidateElement, CandidateRelation } from '../adapter.js';

/** Minimal YAML-ish parser for compose files (services + image + ports + depends_on). */
function parseCompose(raw: string): {
  services: Record<string, { image?: string; ports?: string[]; depends_on?: string[]; environment?: Record<string, string> }>;
} {
  const services: Record<string, { image?: string; ports?: string[]; depends_on?: string[]; environment?: Record<string, string> }> = {};
  let currentService: string | null = null;
  let inServices = false;
  let inPorts = false;
  let inDependsOn = false;
  let inEnvironment = false;

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed === 'services:') {
      inServices = true;
      continue;
    }
    if (inServices && /^\S/.test(line) && !trimmed.startsWith('services:')) {
      inServices = false;
      currentService = null;
    }
    if (!inServices) continue;

    const serviceMatch = line.match(/^  ([a-zA-Z0-9_-]+):\s*$/);
    if (serviceMatch) {
      currentService = serviceMatch[1];
      services[currentService] = {};
      inPorts = false;
      inDependsOn = false;
      inEnvironment = false;
      continue;
    }
    if (!currentService) continue;

    const imageMatch = trimmed.match(/^image:\s*(.+)$/);
    if (imageMatch) {
      services[currentService].image = imageMatch[1].trim();
      continue;
    }
    if (trimmed === 'ports:') {
      inPorts = true;
      inDependsOn = false;
      inEnvironment = false;
      continue;
    }
    if (trimmed === 'depends_on:') {
      inDependsOn = true;
      inPorts = false;
      inEnvironment = false;
      continue;
    }
    if (trimmed === 'environment:') {
      inEnvironment = true;
      inPorts = false;
      inDependsOn = false;
      continue;
    }
    if (inPorts) {
      const portMatch = trimmed.match(/^-\s*["']?(\d+)/);
      if (portMatch) {
        (services[currentService].ports ??= []).push(portMatch[1]);
      } else if (!trimmed.startsWith('-')) {
        inPorts = false;
      }
      continue;
    }
    if (inDependsOn) {
      const depMatch = trimmed.match(/^-\s*([a-zA-Z0-9_-]+)/);
      if (depMatch) {
        (services[currentService].depends_on ??= []).push(depMatch[1]);
      } else if (!trimmed.startsWith('-')) {
        inDependsOn = false;
      }
      continue;
    }
    if (inEnvironment) {
      // AC-12: never copy secret values. Only record that env vars exist.
      const envMatch = trimmed.match(/^[-]?\s*([A-Z_][A-Z0-9_]*)/);
      if (envMatch) {
        (services[currentService].environment ??= {})[envMatch[1]] = '***';
      }
      continue;
    }
  }
  return { services };
}

export const composeAdapter: IngestAdapter = {
  name: 'compose',
  async read(inputPath: string): Promise<IngestResult> {
    const raw = await readFile(inputPath, 'utf8');
    const { services } = parseCompose(raw);
    const now = new Date().toISOString();
    const elements: CandidateElement[] = [];
    const relations: CandidateRelation[] = [];

    for (const [name, svc] of Object.entries(services)) {
      const stableId = `compose-${name}`;
      elements.push({
        stableId,
        type: 'APPLICATION_COMPONENT',
        name,
        resourceAttrs: {
          'service.name': name,
          ...(svc.image ? { 'container.image.name': svc.image } : {}),
        },
        externalRefs: [
          { type: 'docker', title: `Compose service ${name}`, url: `file://${inputPath}#${name}` },
        ],
        evidence: [
          { source: 'compose', artifact: inputPath, observedAt: now, generatedBy: 'compose-adapter' },
        ],
      });

      for (const dep of svc.depends_on ?? []) {
        relations.push({
          stableId: `compose-${name}-to-${dep}`,
          type: 'SERVING',
          sourceStableId: stableId,
          targetStableId: `compose-${dep}`,
          evidence: [
            { source: 'compose', artifact: inputPath, observedAt: now, generatedBy: 'compose-adapter' },
          ],
        });
      }
    }

    return { elements, relations };
  },
};
