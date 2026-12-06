// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-012 AC-6 and AC-7: agent REST callers without the UI session cookie
 * are refused. Real HTTP against a short-lived workspace process.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { createProposal, modelRevision } from './proposals.js';
import { writeModel } from './models.js';
import { withWorkspaceServer, WORKSPACE_REPO_ROOT } from './test-support/with-server.js';

const CHANGE = 'lw-chg-012-one-write-path';

function sample() {
  return parseArchProjectValue({
    name: 'guarded',
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
    relations: [],
    views: [{
      id: 'default',
      name: 'Default',
      viewNodes: [{ elementId: 'a', x: 0, y: 0, width: 160, height: 64 }],
      viewEdges: [],
    }],
  });
}

describe(`${CHANGE} agent REST`, () => {
  it(`[${CHANGE}/AC-6] agent write over REST without UI session is refused and audited`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-012-ac6-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const project = sample();
      await writeModel(archjsonDir, 'guarded', project, 'seed');
      const before = await readFile(join(archjsonDir, 'guarded.archjson'), 'utf8');
      await withWorkspaceServer(dataDir, async ({ base }) => {
        for (const call of [
          () => fetch(`${base}/api/models/guarded`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: stringifyArchProject({ ...project, name: 'hacked' }),
          }),
          () => fetch(`${base}/api/models/guarded/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ project: { ...project, name: 'hacked' } }),
          }),
          () => fetch(`${base}/api/models/guarded/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: stringifyArchProject({ ...project, name: 'hacked' }),
          }),
        ]) {
          const res = await call();
          expect(res.status).toBe(403);
          const body = (await res.json()) as { code: string; hint?: string };
          expect(body.code).toBe('AGENT_WRITE_REQUIRES_PROPOSAL');
          expect(body.hint ?? '').toContain('canvas_act');
        }
        expect(await readFile(join(archjsonDir, 'guarded.archjson'), 'utf8')).toBe(before);
        const auditLines = (await readFile(join(WORKSPACE_REPO_ROOT, '.audit', 'audit.jsonl'), 'utf8'))
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l) as { principalId: string; action: string; result: string });
        const denies = auditLines.filter(
          (r) => r.principalId === 'rest-anonymous' && r.result === 'deny' && ['put', 'save', 'import'].includes(r.action),
        );
        expect(denies.length).toBeGreaterThanOrEqual(3);
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-7] agent cannot accept or reject a proposal over REST`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-012-ac7-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const project = sample();
      await writeModel(archjsonDir, 'guarded', project, 'seed');
      const revision = (await modelRevision(archjsonDir, 'guarded'))!;
      const proposal = await createProposal(archjsonDir, {
        modelId: 'guarded',
        baseRevision: revision,
        operations: [{ op: 'update_element', ref: 'a', set: { name: 'Renamed' } }],
        provenance: {
          principal: { kind: 'agent', id: 'bot' },
          client: { name: 'bot', version: '1.0' },
          transport: 'http',
          createdAt: new Date().toISOString(),
          source: { kind: 'agent' },
          reason: 'ac7',
        },
        status: 'pending',
      });
      await withWorkspaceServer(dataDir, async ({ base }) => {
        for (const action of ['accept', 'reject'] as const) {
          const res = await fetch(`${base}/api/models/guarded/proposals/${proposal.id}/${action}`, {
            method: 'POST',
          });
          expect(res.status).toBe(403);
          const body = (await res.json()) as { code: string };
          expect(body.code).toBe('FORBIDDEN');
        }
        const raw = await readFile(
          join(archjsonDir, '.proposals', 'guarded', `${proposal.id}.json`),
          'utf8',
        );
        expect(JSON.parse(raw).status).toBe('pending');
        const auditLines = (await readFile(join(WORKSPACE_REPO_ROOT, '.audit', 'audit.jsonl'), 'utf8'))
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l) as { principalId: string; action: string; result: string });
        const denies = auditLines.filter(
          (r) =>
            r.principalId === 'rest-anonymous' &&
            r.result === 'deny' &&
            (r.action === 'proposal.accept' || r.action === 'proposal.reject'),
        );
        expect(denies.length).toBeGreaterThanOrEqual(2);
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });
});
