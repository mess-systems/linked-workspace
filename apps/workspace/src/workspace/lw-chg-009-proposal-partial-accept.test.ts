// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Partial accept of a proposal (lw-chg-009-proposal-partial-accept,
 * LW-FR-REV-007, AC-1): accepting selected operations applies only those
 * operations, the saved file passes the schema, the proposal becomes
 * `partially-accepted`, the audit log records both principals, and a
 * selection that references a tempId of an unselected operation is refused.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPolicyEngine, type Principal } from '@linked-workspace/arch-access';
import { loadArchProject, parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { AuditLog } from './audit.js';
import { createProposal, modelRevision, readProposal } from './proposals.js';
import { decideProposal, rawModelText } from './proposal-decide.js';

const CHANGE = 'lw-chg-009-proposal-partial-accept';

const HUMAN: Principal = { type: 'human', id: 'alice', role: 'admin', authenticated: true };

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'lw-partial-'));
  const archjsonDir = join(dir, 'archjson');
  await mkdir(archjsonDir, { recursive: true });
  const project = parseArchProjectValue({
    name: 'm',
    elements: [
      { id: 'el-api', type: 'APPLICATION_COMPONENT', name: 'API' },
      { id: 'el-db', type: 'NODE', name: 'DB' },
    ],
    relations: [{ id: 'rel-1', type: 'SERVING', source: 'el-api', target: 'el-db' }],
    views: [
      {
        id: 'default',
        name: 'D',
        viewNodes: [
          { elementId: 'el-api', x: 0, y: 0 },
          { elementId: 'el-db', x: 200, y: 0 },
        ],
        viewEdges: [{ relationId: 'rel-1' }],
      },
    ],
  });
  await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(project), 'utf8');
  const deps = { archjsonDir, policy: createPolicyEngine({ mode: 'allow-all' }), audit: new AuditLog(dir) };
  const revision = await modelRevision(archjsonDir, 'm');
  return { dir, archjsonDir, deps, revision: revision! };
}

async function makeProposal(archjsonDir: string, revision: string) {
  return createProposal(archjsonDir, {
    modelId: 'm',
    baseRevision: revision,
    operations: [
      { op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name: 'Cache' },
      { op: 'add_relation', tempId: 't2', type: 'SERVING', source: 't1', target: 'el-api' },
      { op: 'update_element', ref: 'el-db', set: { description: 'Primary store' } },
    ] as never,
    provenance: {
      principal: { kind: 'agent', id: 'mcp-bot' },
      client: { name: 'bot', version: '1.0' },
      transport: 'http',
      createdAt: new Date().toISOString(),
      source: { kind: 'agent' },
      reason: 'test',
    },
    status: 'pending',
  });
}

describe(`${CHANGE} partial accept`, () => {
  it(`[${CHANGE}/AC-1] accepting two of three operations applies only those two, the file passes the schema, state is partially-accepted, audit records both principals`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const p = await makeProposal(archjsonDir, revision);
      const res = await decideProposal(deps, HUMAN, 'm', p.id, 'accept', [0, 2]);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.status).toBe('partially-accepted');
        // Only the selected operations were applied.
        expect(res.project!.elements.map((e) => e.name)).toContain('Cache');
        expect(res.project!.relations).toHaveLength(1); // the t1 -> el-api relation was not applied
        expect(res.project!.elements.find((e) => e.id === 'el-db')!.description).toBe('Primary store');
      }
      // The saved file passes the schema.
      const saved = loadArchProject((await rawModelText(archjsonDir, 'm'))!);
      expect(saved.elements).toHaveLength(3);
      expect(saved.relations).toHaveLength(1);
      expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('partially-accepted');
      const audit = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
      expect(audit).toContain('apply_proposal');
      expect(audit).toContain('"proposedBy":"agent:mcp-bot"');
      expect(audit).toContain('"principalId":"alice"');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-1] a selected operation that refers to a tempId of an unselected operation is refused`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const before = await rawModelText(archjsonDir, 'm');
      const p = await makeProposal(archjsonDir, revision);
      // Operation 1 (add_relation) sources t1, created by unselected operation 0.
      const res = await decideProposal(deps, HUMAN, 'm', p.id, 'accept', [1]);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(409);
        expect(res.code).toBe('CONFLICT');
        expect(res.message).toContain('unselected operation 0');
      }
      expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('pending');
      expect(await rawModelText(archjsonDir, 'm')).toBe(before);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-1] an empty, out-of-range or duplicate selection is a 400 and changes nothing`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const before = await rawModelText(archjsonDir, 'm');
      for (const selection of [[], [3], [0, 0], [-1]]) {
        const p = await makeProposal(archjsonDir, revision);
        const res = await decideProposal(deps, HUMAN, 'm', p.id, 'accept', selection);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.status).toBe(400);
          expect(res.code).toBe('INVALID_SELECTION');
        }
        expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('pending');
      }
      expect(await rawModelText(archjsonDir, 'm')).toBe(before);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-1] selecting every operation through the partial path behaves as accept all`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const p = await makeProposal(archjsonDir, revision);
      const res = await decideProposal(deps, HUMAN, 'm', p.id, 'accept', [0, 1, 2]);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.status).toBe('accepted');
        expect(res.project!.relations).toHaveLength(2);
      }
      expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('accepted');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
