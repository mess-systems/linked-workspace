// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-014-new-model-and-import-proposals: model_create and import proposals.
 * AC-2 (reject leaves nothing), AC-3 (agent cannot accept, audited), AC-4
 * (stable id rule), AC-5 (300-element document is one proposal with a
 * preview; accept applies it, reject changes nothing), AC-6 (accept updates an
 * open room), AC-7 (stale import refused with STALE_PROPOSAL + snapshot hint),
 * AC-9 (size limit TOO_LARGE names the limit, no proposal).
 */
import { describe, expect, it, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPolicyEngine, type Principal } from '@linked-workspace/arch-access';
import { archProjectFromYDoc, ensureDocShape, replaceProjectInYDoc } from '@linked-workspace/arch-collab';
import { loadArchProject, parseArchProjectValue, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { Doc as YDoc } from 'yjs';
import { AuditLog } from './audit.js';
import { listModels, readModel, writeModel } from './models.js';
import { decideProposal } from './proposal-decide.js';
import {
  createImportProposal,
  createModelCreateProposal,
  diffProjects,
  importMaxBytes,
} from './proposal-document.js';
import { modelRevision, readProposal } from './proposals.js';

const CHANGE = 'lw-chg-014-new-model-and-import-proposals';

const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const TEMPLATES_DIR = join(REPO_ROOT, 'apps/workspace/templates');
const FONTS_DIR = join(REPO_ROOT, 'apps/workspace/public/fonts');

const HUMAN: Principal = { type: 'human', id: 'alice', role: 'admin', authenticated: true };
const AGENT: Principal = { type: 'agent', id: 'mcp-bot', role: 'agent', authenticated: false };

function seedProject(name = 'm'): ArchProject {
  return parseArchProjectValue({
    name,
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
}

function bigProject(n: number): ArchProject {
  const elements = Array.from({ length: n }, (_, i) => ({
    id: `el-${i}`,
    type: 'APPLICATION_COMPONENT',
    name: `Service ${i}`,
  }));
  return parseArchProjectValue({
    name: 'big',
    elements,
    relations: [],
    views: [
      {
        id: 'default',
        name: 'D',
        viewNodes: elements.map((e, i) => ({ elementId: e.id, x: (i % 20) * 200, y: Math.floor(i / 20) * 120 })),
        viewEdges: [],
      },
    ],
  });
}

async function setup(withModel = true) {
  const dir = await mkdtemp(join(tmpdir(), 'lw-014-'));
  const archjsonDir = join(dir, 'archjson');
  await mkdir(archjsonDir, { recursive: true });
  if (withModel) await writeModel(archjsonDir, 'm', seedProject(), 'seed');
  const deps = { archjsonDir, policy: createPolicyEngine({ mode: 'allow-all' }), audit: new AuditLog(dir) };
  return { dir, archjsonDir, deps };
}

async function cleanup(dir: string) {
  await rm(dir, { recursive: true, force: true });
}

describe(`${CHANGE} document proposals`, () => {
  afterEach(() => {
    delete process.env.LW_IMPORT_MAX_BYTES;
  });

  it(`[${CHANGE}/AC-4] model_create from template cloud-web-service named "Payments API" gets id cloud-web-service-payments-api`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const { proposal, modelId } = await createModelCreateProposal({
        archjsonDir,
        templatesDir: TEMPLATES_DIR,
        fontsDir: FONTS_DIR,
        name: 'Payments API',
        templateId: 'cloud-web-service',
        reason: 'Create a payments architecture',
        sourceKind: 'agent',
        principal: { kind: 'agent', id: 'mcp-bot' },
        client: null,
        transport: 'http',
      });
      expect(modelId).toBe('cloud-web-service-payments-api');
      expect(proposal.kind).toBe('model_create');
      expect(proposal.name).toBe('Payments API');
      expect(proposal.templateId).toBe('cloud-web-service');
      expect(proposal.document?.name).toBe('Payments API');
      // The proposal is stored under the target id even though the model does not exist.
      const stored = await readProposal(archjsonDir, modelId, proposal.id);
      expect(stored?.kind).toBe('model_create');
      expect(await readModel(archjsonDir, modelId)).toBeNull();
      // A new model is all "added" in the diff summary.
      expect(proposal.diffSummary?.added.elements).toBeGreaterThan(0);
      expect(proposal.diffSummary?.removed.elements).toBe(0);
      // The model is created only when a human accepts (AC-1), checked below.
      const accepted = await decideProposal(deps, HUMAN, modelId, proposal.id, 'accept');
      expect(accepted.ok).toBe(true);
      const created = await readModel(archjsonDir, modelId);
      expect(created?.name).toBe('Payments API');
      // The created model passes the schema (it round-trips through loadArchProject).
      expect(() => loadArchProject(stringifyArchProject(created!))).not.toThrow();
      expect((await listModels(archjsonDir)).map((m) => m.id)).toContain(modelId);
    } finally {
      await cleanup(dir);
    }
  });

  it(`[${CHANGE}/AC-2] rejecting a model_create proposal leaves no file and no navigation entry`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const { proposal, modelId } = await createModelCreateProposal({
        archjsonDir,
        templatesDir: TEMPLATES_DIR,
        name: 'Throwaway',
        templateId: 'cloud-web-service',
        reason: 'r',
        sourceKind: 'agent',
        principal: { kind: 'agent', id: 'mcp-bot' },
        client: null,
        transport: 'http',
      });
      const rejected = await decideProposal(deps, HUMAN, modelId, proposal.id, 'reject');
      expect(rejected).toMatchObject({ ok: true, status: 'rejected' });
      expect(await readModel(archjsonDir, modelId)).toBeNull();
      expect((await listModels(archjsonDir)).map((m) => m.id)).not.toContain(modelId);
      expect((await readdir(archjsonDir)).filter((f) => f.endsWith('.archjson')).length).toBe(1);
    } finally {
      await cleanup(dir);
    }
  });

  it(`[${CHANGE}/AC-3] an agent principal cannot accept its own model_create proposal; the denial is audited`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const { proposal, modelId } = await createModelCreateProposal({
        archjsonDir,
        templatesDir: TEMPLATES_DIR,
        name: 'Bot model',
        templateId: 'cloud-web-service',
        reason: 'r',
        sourceKind: 'agent',
        principal: { kind: 'agent', id: 'mcp-bot' },
        client: null,
        transport: 'http',
      });
      const denied = await decideProposal(deps, AGENT, modelId, proposal.id, 'accept');
      expect(denied.ok).toBe(false);
      if (!denied.ok) {
        expect(denied.status).toBe(403);
        expect(denied.code).toBe('FORBIDDEN');
      }
      expect(await readModel(archjsonDir, modelId)).toBeNull();
      const auditLines = (await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8'))
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as { principalType: string; result: string; action: string });
      expect(auditLines.some((r) => r.principalType === 'agent' && r.result === 'deny' && r.action === 'proposal.accept')).toBe(true);
    } finally {
      await cleanup(dir);
    }
  });

  it(`[${CHANGE}/AC-5] a 300-element document becomes one import proposal with a preview; accept applies it, reject changes nothing`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const revision = (await modelRevision(archjsonDir, 'm'))!;
      const big = bigProject(300);
      const proposal = await createImportProposal({
        archjsonDir,
        fontsDir: FONTS_DIR,
        modelId: 'm',
        baseRevision: revision,
        archjsonRaw: stringifyArchProject(big),
        reason: 'landing zone',
        sourceKind: 'import',
        principal: { kind: 'agent', id: 'mcp-bot' },
        client: null,
        transport: 'http',
      });
      expect(proposal.kind).toBe('import');
      expect(proposal.diffSummary?.added.elements).toBe(300);
      expect(proposal.diffSummary?.removed.elements).toBe(2);
      expect(typeof proposal.previewPng).toBe('string');
      expect((proposal.previewPng ?? '').length).toBeGreaterThan(1000);

      // Reject changes nothing.
      const before = await readFile(join(archjsonDir, 'm.archjson'), 'utf8');
      const rejected = await decideProposal(deps, HUMAN, 'm', proposal.id, 'reject');
      expect(rejected).toMatchObject({ ok: true, status: 'rejected' });
      expect(await readFile(join(archjsonDir, 'm.archjson'), 'utf8')).toBe(before);

      // A second proposal, accepted, applies the whole document atomically.
      const proposal2 = await createImportProposal({
        archjsonDir,
        modelId: 'm',
        baseRevision: revision,
        archjsonRaw: stringifyArchProject(big),
        reason: 'landing zone',
        sourceKind: 'import',
        principal: { kind: 'agent', id: 'mcp-bot' },
        client: null,
        transport: 'http',
      });
      const accepted = await decideProposal(deps, HUMAN, 'm', proposal2.id, 'accept');
      expect(accepted.ok).toBe(true);
      const after = await readModel(archjsonDir, 'm');
      expect(after?.elements.length).toBe(300);
      expect(() => loadArchProject(stringifyArchProject(after!))).not.toThrow();
    } finally {
      await cleanup(dir);
    }
  });

  it(`[${CHANGE}/AC-6] accepting an import proposal updates an open room (applied: room) without touching the file path first`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
    const ydoc = new YDoc();
      ensureDocShape(ydoc);
      replaceProjectInYDoc(ydoc, seedProject());
      const roomDeps = { ...deps, getRoom: () => ydoc as YDoc };
      const revision = (await modelRevision(archjsonDir, 'm'))!;
      const next = bigProject(5);
      next.name = 'm';
      const proposal = await createImportProposal({
        archjsonDir,
        modelId: 'm',
        baseRevision: revision,
        archjsonRaw: stringifyArchProject(next),
        reason: 'replace',
        sourceKind: 'import',
        principal: { kind: 'agent', id: 'mcp-bot' },
        client: null,
        transport: 'http',
      });
      const accepted = await decideProposal(roomDeps, HUMAN, 'm', proposal.id, 'accept');
      expect(accepted.ok).toBe(true);
      if (accepted.ok) expect(accepted.applied).toBe('room');
      expect(archProjectFromYDoc(ydoc).elements.length).toBe(5);
    } finally {
      await cleanup(dir);
    }
  });

  it(`[${CHANGE}/AC-7] a stale import proposal is refused with STALE_PROPOSAL and a hint to take a new snapshot`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const revision = (await modelRevision(archjsonDir, 'm'))!;
      const proposal = await createImportProposal({
        archjsonDir,
        modelId: 'm',
        baseRevision: revision,
        archjsonRaw: stringifyArchProject(bigProject(3)),
        reason: 'r',
        sourceKind: 'import',
        principal: { kind: 'agent', id: 'mcp-bot' },
        client: null,
        transport: 'http',
      });
      // The model moves on after the proposal was created.
      await writeModel(archjsonDir, 'm', { ...seedProject(), name: 'm2' }, 'seed');
      const res = await decideProposal(deps, HUMAN, 'm', proposal.id, 'accept');
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(409);
        expect(res.code).toBe('STALE_PROPOSAL');
        expect((res.hint ?? '')).toContain('canvas_snapshot');
      }
      expect((await readModel(archjsonDir, 'm'))?.name).toBe('m2');
    } finally {
      await cleanup(dir);
    }
  });

  it(`[${CHANGE}/AC-9] an over-limit import is refused with TOO_LARGE naming the limit and creates no proposal`, async () => {
    const { dir, archjsonDir, deps: _deps } = await setup();
    try {
      process.env.LW_IMPORT_MAX_BYTES = '1024';
      expect(importMaxBytes()).toBe(1024);
      const revision = (await modelRevision(archjsonDir, 'm'))!;
      let caught: unknown;
      try {
        await createImportProposal({
          archjsonDir,
          modelId: 'm',
          baseRevision: revision,
          archjsonRaw: stringifyArchProject(bigProject(50)),
          reason: 'r',
          sourceKind: 'import',
          principal: { kind: 'agent', id: 'mcp-bot' },
          client: null,
          transport: 'http',
        });
      } catch (e) {
        caught = e;
      }
      const we = caught as { code: string; message: string };
      expect(we.code).toBe('TOO_LARGE');
      expect(we.message).toContain('1024');
      const proposalsDir = join(archjsonDir, '.proposals', 'm');
      await expect(readdir(proposalsDir)).rejects.toThrow();
    } finally {
      await cleanup(dir);
    }
  });

  it('model_create with a duplicate name is refused at proposal time with DUPLICATE_NAME', async () => {
    const { dir, archjsonDir } = await setup();
    try {
      await writeModel(archjsonDir, 'm', seedProject('Taken'), 'seed');
      let caught: unknown;
      try {
        await createModelCreateProposal({
          archjsonDir,
          templatesDir: TEMPLATES_DIR,
          name: 'taken',
          templateId: 'cloud-web-service',
          reason: 'r',
          sourceKind: 'agent',
          principal: { kind: 'agent', id: 'mcp-bot' },
          client: null,
          transport: 'http',
        });
      } catch (e) {
        caught = e;
      }
      expect((caught as { code: string }).code).toBe('DUPLICATE_NAME');
    } finally {
      await cleanup(dir);
    }
  });

  it('canvas_import against a missing model returns MODEL_NOT_FOUND with the available models', async () => {
    const { dir, archjsonDir } = await setup();
    try {
      let caught: unknown;
      try {
        await createImportProposal({
          archjsonDir,
          modelId: 'nope',
          baseRevision: `sha256:${'0'.repeat(64)}`,
          archjsonRaw: stringifyArchProject(seedProject()),
          reason: 'r',
          sourceKind: 'import',
          principal: { kind: 'agent', id: 'mcp-bot' },
          client: null,
          transport: 'http',
        });
      } catch (e) {
        caught = e;
      }
      const we = caught as { code: string; details?: { available?: { id: string }[] } };
      expect(we.code).toBe('MODEL_NOT_FOUND');
      expect(we.details?.available?.map((m) => m.id)).toContain('m');
    } finally {
      await cleanup(dir);
    }
  });

  it('diffProjects counts added, changed and removed elements, relations and views by id', async () => {
    const a = seedProject();
    const b = parseArchProjectValue({
      name: 'm',
      elements: [
        { id: 'el-api', type: 'APPLICATION_COMPONENT', name: 'API renamed' },
        { id: 'el-new', type: 'NODE', name: 'New' },
      ],
      relations: [],
      views: [{ id: 'default', name: 'D2', viewNodes: [], viewEdges: [] }],
    });
    const d = diffProjects(a, b);
    expect(d.added).toEqual({ elements: 1, relations: 0, views: 0 });
    expect(d.changed).toEqual({ elements: 1, relations: 0, views: 1 });
    expect(d.removed).toEqual({ elements: 1, relations: 1, views: 0 });
  });
});
