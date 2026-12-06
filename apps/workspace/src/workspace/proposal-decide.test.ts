// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Decide-path scenarios of lw-chg-004-mcp-canvas-snapshot-act:
 * AC-11 (reject leaves the model byte-identical), AC-12 (agent cannot
 * accept, denial audited), AC-13 (stale cannot be accepted), AC-14 (accept
 * applies all operations, file passes the schema, audit has both principals).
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

const CHANGE = 'lw-chg-004-mcp-canvas-snapshot-act';

const HUMAN: Principal = { type: 'human', id: 'alice', role: 'admin', authenticated: true };
const AGENT: Principal = { type: 'agent', id: 'mcp-bot', role: 'agent', authenticated: false };

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'lw-decide-'));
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

async function makeProposal(archjsonDir: string, revision: string, ops: unknown[]) {
  return createProposal(archjsonDir, {
    modelId: 'm',
    baseRevision: revision,
    operations: ops as never,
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

const THREE_OPS = [
  { op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name: 'Cache' },
  { op: 'add_relation', tempId: 't2', type: 'SERVING', source: 't1', target: 'el-api' },
  { op: 'update_element', ref: 'el-db', set: { description: 'Primary store' } },
];

describe(`${CHANGE} proposal decide path`, () => {
  it(`[${CHANGE}/AC-11] reject leaves the model byte for byte unchanged`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const before = await rawModelText(archjsonDir, 'm');
      const p = await makeProposal(archjsonDir, revision, THREE_OPS);
      const res = await decideProposal(deps, HUMAN, 'm', p.id, 'reject');
      expect(res.ok).toBe(true);
      expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('rejected');
      expect(await rawModelText(archjsonDir, 'm')).toBe(before);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-12] an agent principal cannot accept its own proposal; the denial is audited`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const p = await makeProposal(archjsonDir, revision, THREE_OPS);
      const res = await decideProposal(deps, AGENT, 'm', p.id, 'accept');
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.status).toBe(403);
      expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('pending');
      const audit = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
      expect(audit).toContain('"principalType":"agent"');
      expect(audit).toContain('"result":"deny"');
      expect(audit).toContain('proposal.accept');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-13] a stale proposal is marked and cannot be accepted`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const p = await makeProposal(archjsonDir, revision, THREE_OPS);
      // The model moves on after the proposal was created.
      const project = loadArchProject((await rawModelText(archjsonDir, 'm'))!);
      project.elements.push({ id: 'el-x', type: 'APPLICATION_COMPONENT', name: 'X' });
      await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(project), 'utf8');
      const res = await decideProposal(deps, HUMAN, 'm', p.id, 'accept');
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(409);
        expect(res.code).toBe('STALE_PROPOSAL');
      }
      expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('pending');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-14] accept applies every operation, the file passes the schema, audit records both principals`, async () => {
    const { dir, archjsonDir, deps, revision } = await setup();
    try {
      const p = await makeProposal(archjsonDir, revision, THREE_OPS);
      const res = await decideProposal(deps, HUMAN, 'm', p.id, 'accept');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.status).toBe('accepted');
        expect(res.project!.elements.map((e) => e.name)).toContain('Cache');
        expect(res.project!.relations.some((r) => r.target === 'el-api' && r.source.startsWith('el-'))).toBe(true);
        expect(res.project!.elements.find((e) => e.id === 'el-db')!.description).toBe('Primary store');
      }
      // The saved file passes the schema.
      const saved = loadArchProject((await rawModelText(archjsonDir, 'm'))!);
      expect(saved.elements).toHaveLength(3);
      expect((await readProposal(archjsonDir, 'm', p.id))!.status).toBe('accepted');
      const audit = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
      expect(audit).toContain('apply_proposal');
      expect(audit).toContain('"proposedBy":"agent:mcp-bot"');
      expect(audit).toContain('"principalId":"alice"');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
