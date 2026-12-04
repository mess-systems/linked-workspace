// SPDX-License-Identifier: AGPL-3.0-only
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadArchProject, stringifyArchProject } from '@linked-workspace/arch-core';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { composeToArchProject, elementTypeForService, slugId } from './compose-to-archjson.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../../..');
const fixturePath = join(repoRoot, 'tools/fixtures/compose/sample-compose.yml');

async function fixtureYaml(): Promise<string> {
  return readFile(fixturePath, 'utf8');
}

describe('composeToArchProject', () => {
  it('produces a valid ArchProject that round-trips through loadArchProject', async () => {
    const project = composeToArchProject(await fixtureYaml());
    const reloaded = loadArchProject(stringifyArchProject(project));
    expect(reloaded.name).toBe('sample-stack');
    expect(reloaded.views).toHaveLength(1);
  });

  it('maps services with image-name heuristics', async () => {
    const project = composeToArchProject(await fixtureYaml());
    const typeById = new Map(project.elements.map((el) => [el.id, el.type]));
    expect(typeById.get('svc-gateway')).toBe('APPLICATION_COMPONENT');
    expect(typeById.get('svc-api')).toBe('APPLICATION_SERVICE');
    expect(typeById.get('svc-worker')).toBe('APPLICATION_SERVICE');
    expect(typeById.get('svc-db')).toBe('SYSTEM_SOFTWARE');
    expect(typeById.get('svc-cache')).toBe('SYSTEM_SOFTWARE');
    expect(typeById.get('svc-queue')).toBe('SYSTEM_SOFTWARE');
  });

  it('creates ASSOCIATION relations for depends_on with condition labels', async () => {
    const project = composeToArchProject(await fixtureYaml());
    const dep = project.relations.find((r) => r.id === slugId('rel-dep', 'gateway--api'));
    expect(dep).toBeDefined();
    expect(dep!.type).toBe('ASSOCIATION');
    expect(dep!.label).toBe('service_healthy');
    const listDep = project.relations.find((r) => r.id === slugId('rel-dep', 'api--db'));
    expect(listDep!.label).toBe('service_started');
  });

  it('creates ARTIFACT elements + ACCESS relations only for mounted named volumes', async () => {
    const project = composeToArchProject(await fixtureYaml());
    const volumes = project.elements.filter((el) => el.type === 'ARTIFACT');
    expect(volumes.map((v) => v.name).sort()).toEqual(['api-data', 'db-data']);
    const access = project.relations.filter((r) => r.type === 'ACCESS');
    expect(access).toHaveLength(2);
  });

  it('records ports and profiles as docker:* properties', async () => {
    const project = composeToArchProject(await fixtureYaml());
    const api = project.elements.find((el) => el.id === 'svc-api')!;
    expect(api.properties?.['docker:ports']).toBe('3000:3000');
    expect(api.properties?.['docker:image']).toBe('build:./api');
    const worker = project.elements.find((el) => el.id === 'svc-worker')!;
    expect(worker.properties?.['docker:profiles']).toBe('jobs');
  });

  it('places every element exactly once in the generated view', async () => {
    const project = composeToArchProject(await fixtureYaml());
    const view = project.views[0]!;
    const placed = view.viewNodes.map((n) => n.elementId).sort();
    expect(placed).toEqual(project.elements.map((el) => el.id).sort());
    expect(view.viewEdges).toHaveLength(project.relations.length);
  });

  it('is deterministic across runs (idempotent re-import)', async () => {
    const yamlText = await fixtureYaml();
    const a = stringifyArchProject(composeToArchProject(yamlText));
    const b = stringifyArchProject(composeToArchProject(yamlText));
    expect(a).toBe(b);
  });

  it('honors name and viewId overrides', async () => {
    const project = composeToArchProject(await fixtureYaml(), {
      name: 'my-stack',
      viewId: 'compose',
    });
    expect(project.name).toBe('my-stack');
    expect(project.views[0]!.id).toBe('compose');
  });

  it('rejects compose files without services', () => {
    expect(() => composeToArchProject('volumes: {}')).toThrow(/no services/);
  });

  it('renders the imported project to a PNG buffer', async () => {
    const project = composeToArchProject(await fixtureYaml());
    const png = await renderArchJsonToPngBuffer(stringifyArchProject(project), {
      viewId: 'default',
    });
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(Buffer.from(png.subarray(0, 8))).toEqual(pngMagic);
  });
});

describe('elementTypeForService', () => {
  it('matches on service name when image is generic', () => {
    expect(elementTypeForService('surrealdb', { image: 'surrealdb/surrealdb:latest' })).toBe(
      'SYSTEM_SOFTWARE',
    );
    expect(elementTypeForService('agentgateway', { build: '.' })).toBe('APPLICATION_COMPONENT');
  });
});
