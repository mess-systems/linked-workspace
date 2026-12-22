// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 tests: ingestion adapters + runner (AC-9, AC-10, AC-11, AC-12).
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import { composeAdapter } from './adapters/compose.js';
import { k8sAdapter } from './adapters/k8s.js';
import { lineageAdapter } from './adapters/lineage.js';
import { computeDelta } from './runner.js';
import { listAdapters, getAdapter } from './registry.js';

const CHANGE = 'lw-chg-034-architecture-knowledge-standards';

describe(`${CHANGE} Pillar 3: ingestion`, () => {
  it(`[${CHANGE}/AC-11] compose adapter parses services and depends_on`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-ingest-'));
    try {
      const composePath = join(dir, 'docker-compose.yml');
      await writeFile(
        composePath,
        `services:
  web:
    image: nginx:latest
    ports:
      - "8080:80"
    depends_on:
      - api
  api:
    image: myapp/api:1.0
`,
      );
      const result = await composeAdapter.read(composePath);
      expect(result.elements.length).toBe(2);
      expect(result.elements.some((e) => e.name === 'web')).toBe(true);
      expect(result.elements.some((e) => e.name === 'api')).toBe(true);
      expect(result.relations.length).toBe(1);
      // Canonical parser maps depends_on to ASSOCIATION with condition label.
      expect(result.relations[0]!.type).toBe('ASSOCIATION');
      const web = result.elements.find((e) => e.name === 'web')!;
      expect(web.resourceAttrs['service.name']).toBe('web');
      expect(web.resourceAttrs['container.image.name']).toBe('nginx:latest');
      expect(web.evidence.length).toBeGreaterThan(0);
      expect(web.externalRefs.some((r) => r.type === 'docker')).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-12] compose adapter never copies secret env values`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-ingest-'));
    try {
      const composePath = join(dir, 'docker-compose.yml');
      await writeFile(
        composePath,
        `services:
  app:
    image: myapp:1.0
    environment:
      - DB_PASSWORD=supersecret123
      - API_KEY=abc123xyz
`,
      );
      const result = await composeAdapter.read(composePath);
      const json = JSON.stringify(result);
      expect(json).not.toContain('supersecret123');
      expect(json).not.toContain('abc123xyz');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-11] k8s adapter parses Deployments and Services`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-ingest-'));
    try {
      const k8sPath = join(dir, 'deploy.yaml');
      await writeFile(
        k8sPath,
        `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: prod
---
apiVersion: v1
kind: Service
metadata:
  name: web
  namespace: prod
`,
      );
      const result = await k8sAdapter.read(k8sPath);
      expect(result.elements.length).toBe(2);
      const dep = result.elements.find((e) => e.resourceAttrs['k8s.workload.kind'] === 'Deployment');
      expect(dep).toBeDefined();
      expect(dep!.resourceAttrs['k8s.namespace.name']).toBe('prod');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-11] lineage adapter parses OpenLineage events`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-ingest-'));
    try {
      const lineagePath = join(dir, 'lineage.json');
      await writeFile(
        lineagePath,
        JSON.stringify({
          eventType: 'COMPLETE',
          job: { namespace: 'prod', name: 'etl-job' },
          inputs: [{ namespace: 'prod', name: 'raw_table' }],
          outputs: [{ namespace: 'prod', name: 'curated_table' }],
        }),
      );
      const result = await lineageAdapter.read(lineagePath);
      expect(result.elements.length).toBe(3);
      expect(result.relations.length).toBe(2);
      expect(result.elements.some((e) => e.externalRefs.some((r) => r.type === 'openmetadata'))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-10] runner computes delta against existing model`, () => {
    const existing = parseArchProjectValue({
      name: 'm',
      elements: [
        {
          id: 'el-web',
          type: 'APPLICATION_COMPONENT',
          name: 'web',
          resourceAttrs: { 'service.name': 'web' },
        } as never,
      ],
      relations: [],
      views: [{ id: 'default', name: 'Default', viewNodes: [], viewEdges: [] }],
    });

    const result = {
      elements: [
        {
          stableId: 'compose-web',
          type: 'APPLICATION_COMPONENT',
          name: 'web',
          resourceAttrs: { 'service.name': 'web' },
          externalRefs: [],
          evidence: [],
        },
        {
          stableId: 'compose-api',
          type: 'APPLICATION_COMPONENT',
          name: 'api',
          resourceAttrs: { 'service.name': 'api' },
          externalRefs: [],
          evidence: [],
        },
      ],
      relations: [],
    };

    const delta = computeDelta(result, existing);
    expect(delta.addedElements).toHaveLength(1);
    expect(delta.addedElements[0]!.name).toBe('api');
    expect(delta.unchangedCount).toBe(1);
  });

  it(`[${CHANGE}/AC-9] adapter registry lists all built-in adapters`, () => {
    const names = listAdapters();
    expect(names).toContain('compose');
    expect(names).toContain('k8s');
    expect(names).toContain('lineage');
    expect(getAdapter('compose')).toBeDefined();
    expect(getAdapter('nonexistent')).toBeUndefined();
  });
});
