// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-027: add_element must honor the same `set` contract as update_element.
 * Found live via MCP: properties sent with add_element were silently dropped on
 * accept, so vendor icons (lw-chg-020) could never resolve from agent proposals.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArchProjectValue, type ArchProject } from '@linked-workspace/arch-core';
import { resolvePackIcon, type LoadedIconPack } from '@linked-workspace/arch-core';
import { createPolicyEngine } from '@linked-workspace/arch-access';
import { AuditLog } from './audit.js';
import { writeModel, readModel } from './models.js';
import { createProposal, readProposal, revisionOfProject } from './proposals.js';
import { decideProposal } from './proposal-decide.js';
import { validateOperations } from './canvas-ops.js';

const CHANGE = 'lw-chg-027-add-element-set';
const HUMAN = { type: 'human', id: 'alice', role: 'admin', authenticated: true } as never;
const AGENT = { type: 'agent', id: 'mcp-bot', role: 'agent', authenticated: false } as never;

function seed(): ArchProject {
  return parseArchProjectValue({
    name: 'm',
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
  });
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'lw-027-'));
  const archjsonDir = join(dir, 'archjson');
  await mkdir(archjsonDir, { recursive: true });
  await writeModel(archjsonDir, 'm', seed(), 'seed');
  const deps = { archjsonDir, policy: createPolicyEngine({ mode: 'allow-all' }), audit: new AuditLog(dir) };
  return { dir, archjsonDir, deps };
}

const ADD_WITH_PROPS = [
  {
    op: 'add_element',
    tempId: 'vm1',
    type: 'NODE',
    name: 'VM 1',
    set: { properties: { provider: 'fixturecloud', kind: 'compute' } },
  },
  { op: 'place', ref: 'vm1', x: 100, y: 100 },
] as never;

describe(CHANGE, () => {
  it(`[${CHANGE}/AC-1] add_element set.properties survives accept`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const project = (await readModel(archjsonDir, 'm'))!;
      const proposal = await createProposal(archjsonDir, {
        modelId: 'm',
        baseRevision: revisionOfProject(project),
        kind: 'canvas',
        operations: ADD_WITH_PROPS,
        provenance: { principal: AGENT, client: null, transport: 'http', source: { kind: 'agent' } },
        status: 'pending',
      } as never);
      const accepted = await decideProposal(deps, HUMAN, 'm', proposal.id, 'accept');
      expect(accepted.ok).toBe(true);
      const after = (await readModel(archjsonDir, 'm'))!;
      const el = after.elements.find((e) => e.name === 'VM 1')!;
      expect(el.properties).toEqual({ provider: 'fixturecloud', kind: 'compute' });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-2] add_element set validates like update_element`, async () => {
    const { dir, archjsonDir } = await setup();
    try {
      const project = (await readModel(archjsonDir, 'm'))!;
      const bad = validateOperations(project, 'default', [
        { op: 'add_element', tempId: 'x', type: 'NODE', name: 'X', set: { bogus: 1 } },
      ] as never);
      expect(bad.results.some((r) => !r.ok)).toBe(true);
      const good = validateOperations(project, 'default', ADD_WITH_PROPS);
      expect(good.results.every((r) => r.ok)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-3] update_element set.properties still works (regression)` , async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const project = (await readModel(archjsonDir, 'm'))!;
      const proposal = await createProposal(archjsonDir, {
        modelId: 'm',
        baseRevision: revisionOfProject(project),
        kind: 'canvas',
        operations: [{ op: 'update_element', ref: 'a', set: { properties: { provider: 'fixturecloud' } } }] as never,
        provenance: { principal: AGENT, client: null, transport: 'http', source: { kind: 'agent' } },
        status: 'pending',
      } as never);
      const accepted = await decideProposal(deps, HUMAN, 'm', proposal.id, 'accept');
      expect(accepted.ok).toBe(true);
      const after = (await readModel(archjsonDir, 'm'))!;
      expect(after.elements.find((e) => e.id === 'a')!.properties).toEqual({ provider: 'fixturecloud' });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-4] persisted properties resolve a pack icon`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const project = (await readModel(archjsonDir, 'm'))!;
      const proposal = await createProposal(archjsonDir, {
        modelId: 'm',
        baseRevision: revisionOfProject(project),
        kind: 'canvas',
        operations: ADD_WITH_PROPS,
        provenance: { principal: AGENT, client: null, transport: 'http', source: { kind: 'agent' } },
        status: 'pending',
      } as never);
      await decideProposal(deps, HUMAN, 'm', proposal.id, 'accept');
      const after = (await readModel(archjsonDir, 'm'))!;
      const el = after.elements.find((e) => e.name === 'VM 1')!;
      const pack: LoadedIconPack = {
        manifest: {
          id: 'fixture-vendor',
          name: 'Fixture',
          license: 'CC0-1.0',
          source: 'https://example.com/x',
          entries: [{ provider: 'fixturecloud', kind: 'compute', asset: 'compute.svg' }],
        },
        assets: { 'compute.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' },
      };
      const hit = resolvePackIcon(el.properties, el.type, [pack]);
      expect(hit?.imageKey).toBe('fixture-vendor/compute.svg');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
