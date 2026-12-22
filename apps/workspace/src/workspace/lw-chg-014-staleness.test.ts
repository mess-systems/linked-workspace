// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Review follow-ups for lw-chg-014-new-model-and-import-proposals:
 * Q-05: model_create staleness (target id already taken) is computed by ONE
 * shared helper (isModelCreateProposalStale) used by both the REST list and
 * the MCP proposal views; after a model_create proposal is accepted, REST
 * list and MCP proposal_get both report stale=true.
 * Q-06: listModelCreateProposals ignores stray `.proposals` subdirectories
 * that hold no model_create proposal.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { writeModel } from './models.js';
import { createProposal, isModelCreateProposalStale, listModelCreateProposals, type Proposal } from './proposals.js';
import { withWorkspaceServer } from './test-support/with-server.js';

const CHANGE = 'lw-chg-014-new-model-and-import-proposals';

function sample(name: string) {
  return parseArchProjectValue({
    name,
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
    relations: [],
    views: [{ id: 'default', name: 'Default', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
  });
}

function provenance() {
  return {
    principal: { kind: 'agent', id: 'mcp-bot' },
    client: { name: 'bot', version: '1.0' },
    transport: 'http' as const,
    createdAt: new Date().toISOString(),
    source: { kind: 'agent' as const },
    reason: 'test',
  };
}

describe(`${CHANGE} review follow-ups`, () => {
  it(`[${CHANGE}/Q-06] listModelCreateProposals ignores a stray .proposals subdir without model_create proposals`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-014-q06-'));
    const archjsonDir = join(dir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      await writeModel(archjsonDir, 'm', sample('m'), 'seed');
      // Stray directory with an operations proposal: not a model_create.
      await createProposal(archjsonDir, {
        modelId: 'not-a-model',
        baseRevision: 'sha256:abc',
        operations: [{ op: 'update_element', ref: 'a', set: { name: 'b' } }],
        provenance: provenance(),
        status: 'pending',
      } as Omit<Proposal, 'id'>);
      // A real model_create proposal under its (not yet existing) target id.
      const mc = await createProposal(archjsonDir, {
        modelId: 'custom-shop',
        kind: 'model_create',
        operations: [],
        document: sample('Shop'),
        provenance: provenance(),
        status: 'pending',
      } as Omit<Proposal, 'id'>);
      const listed = await listModelCreateProposals(archjsonDir);
      expect(listed.map((p) => p.id)).toEqual([mc.id]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/Q-05] after a model_create proposal is accepted, REST list and MCP proposal_get both report stale=false (decided proposals are never stale, lw-chg-033 P3/D5)`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-014-q05-'));
    const archjsonDir = join(dir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      await writeModel(archjsonDir, 'm', sample('m'), 'seed');
      await withWorkspaceServer(dir, async ({ base }) => {
        // UI session cookie: in no-auth mode this makes the REST principal a human.
        const home = await fetch(`${base}/`);
        const cookie = (home.headers.get('set-cookie') ?? '').split(';')[0]!;
        expect(cookie.startsWith('lw_ui=')).toBe(true);
        const client = new Client(
          { name: 'q05-client', version: '1.0.0' },
          { versionNegotiation: { mode: { pin: '2026-07-28' } } } as never,
        );
        await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
        try {
          const created = await client.callTool({
            name: 'model_create',
            arguments: { name: 'Shop', archjson: stringifyArchProject(sample('Shop')), reason: 'test', source: { kind: 'agent' } },
          });
          expect(created.isError).toBeFalsy();
          const { proposalId, modelId } = created.structuredContent as { proposalId: string; modelId: string };
          expect(modelId).toBe('custom-shop');

          // Before accept: the shared helper and the REST list report not stale
          // (MCP proposal_get on the target is not reachable yet: the model does
          // not exist, so the tool answers MODEL_NOT_FOUND).
          const { readProposal, isModelCreateProposalStale: staleHelper } = await import('./proposals.js');
          const storedBefore = (await readProposal(archjsonDir, modelId, proposalId))!;
          expect(await staleHelper(archjsonDir, storedBefore)).toBe(false);
          const listBefore = await fetch(`${base}/api/models/m/proposals`, { headers: { cookie } });
          const listBeforeBody = (await listBefore.json()) as { proposals: { id: string; stale: boolean }[] };
          expect(listBeforeBody.proposals.find((p) => p.id === proposalId)?.stale).toBe(false);

          // A human accepts through REST (no-auth server: local human principal).
          const acc = await fetch(`${base}/api/models/${modelId}/proposals/${proposalId}/accept`, { method: 'POST', headers: { cookie } });
          expect(acc.ok, `accept failed: ${acc.status} ${await acc.text()}`).toBe(true);

          // REST list on another model: decided proposals are never stale (D5).
          const listRes = await fetch(`${base}/api/models/m/proposals`, { headers: { cookie } });
          expect(listRes.ok).toBe(true);
          const listBody = (await listRes.json()) as { proposals: { id: string; stale: boolean }[] };
          expect(listBody.proposals.find((p) => p.id === proposalId)?.stale).toBe(false);

          // MCP proposal_get on the now-existing target: decided, never stale (D5).
          const after = await client.callTool({ name: 'proposal_get', arguments: { modelId, proposalId } });
          expect((after.structuredContent as { stale: boolean }).stale).toBe(false);

          // And the shared helper agrees with both surfaces (D5 short-circuit).
          const stored = (await readProposal(archjsonDir, modelId, proposalId))!;
          expect(await isModelCreateProposalStale(archjsonDir, stored)).toBe(false);
        } finally {
          await client.close();
        }
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
