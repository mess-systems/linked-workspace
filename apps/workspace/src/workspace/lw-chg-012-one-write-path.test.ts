// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-012-one-write-path acceptance tests for the shared write path
 * (AC-2, AC-3, AC-4) and HTTP export (AC-5). UI scenarios AC-1 and AC-8 are
 * Playwright e2e.
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createPolicyEngine, type Principal } from '@linked-workspace/arch-access';
import {
  ensureDocShape,
  replaceProjectInYDoc,
  archProjectFromYDoc,
} from '@linked-workspace/arch-collab';
import {
  loadArchProject,
  parseArchProjectValue,
  stringifyArchProject,
  type ArchProject,
} from '@linked-workspace/arch-core';
import type { Doc as YDoc } from 'yjs';
import { AuditLog } from './audit.js';
import { listHistoryWithDiffs } from './history.js';
import { buildModelExport, type ExportFormat } from './model-export.js';
import { readModel, writeModel } from './models.js';
import { createProposal, modelRevision, revisionOfProject } from './proposals.js';
import { decideProposal } from './proposal-decide.js';
import { applyModelWrite, type WritePathDeps } from './write-path.js';

const FONTS_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '../../public/fonts');

const CHANGE = 'lw-chg-012-one-write-path';
const HUMAN: Principal = { type: 'human', id: 'alice', role: 'admin', authenticated: true };

const require = createRequire(import.meta.url);
const Y = require('yjs') as { Doc: new () => YDoc };

function sample(name: string): ArchProject {
  return parseArchProjectValue({
    name,
    elements: [
      { id: 'el-a', type: 'APPLICATION_COMPONENT', name: 'Alpha' },
      { id: 'el-b', type: 'APPLICATION_COMPONENT', name: 'Beta' },
    ],
    relations: [{ id: 'rel-1', type: 'SERVING', source: 'el-a', target: 'el-b' }],
    views: [{
      id: 'default',
      name: 'Default',
      viewNodes: [
        { elementId: 'el-a', x: 0, y: 0, width: 160, height: 64 },
        { elementId: 'el-b', x: 200, y: 0, width: 160, height: 64 },
      ],
      viewEdges: [{ relationId: 'rel-1' }],
    }],
  });
}

function nextDoc(base: ArchProject, title: string): ArchProject {
  return parseArchProjectValue({
    ...base,
    name: title,
    elements: [
      ...base.elements,
      { id: 'el-c', type: 'SYSTEM_SOFTWARE', name: 'Cache' },
    ],
    views: base.views.map((v) => ({
      ...v,
      viewNodes: [...v.viewNodes, { elementId: 'el-c', x: 400, y: 0, width: 160, height: 64 }],
    })),
  });
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'lw-012-'));
  const archjsonDir = join(dir, 'archjson');
  await mkdir(archjsonDir, { recursive: true });
  const rooms = new Map<string, YDoc>();
  const deps: WritePathDeps = {
    archjsonDir,
    audit: new AuditLog(dir),
    getRoom: (id) => rooms.get(id),
  };
  return { dir, archjsonDir, deps, rooms };
}

describe(`${CHANGE} write path`, () => {
  it(`[${CHANGE}/AC-2] stale If-Match is refused and file and room stay unchanged`, async () => {
    const { dir, archjsonDir, deps, rooms } = await setup();
    try {
      const base = sample('m');
      await writeModel(archjsonDir, 'm', base, HUMAN.id);
      const ydoc = new Y.Doc();
      ensureDocShape(ydoc);
      replaceProjectInYDoc(ydoc, base);
      rooms.set('m', ydoc);
      const current = revisionOfProject(base);
      const beforeFile = await readFile(join(archjsonDir, 'm.archjson'), 'utf8');
      const beforeRoom = stringifyArchProject(archProjectFromYDoc(ydoc));

      const res = await applyModelWrite(deps, {
        modelId: 'm',
        project: nextDoc(base, 'stale-write'),
        principal: HUMAN,
        ifMatch: 'sha256:0000000000000000000000000000000000000000000000000000000000000000',
        auditAction: 'put',
        auditSource: 'api',
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(409);
        expect(res.error.code).toBe('CONFLICT');
        expect(res.error.details?.revision).toBe(current);
      }
      expect(await readFile(join(archjsonDir, 'm.archjson'), 'utf8')).toBe(beforeFile);
      expect(stringifyArchProject(archProjectFromYDoc(ydoc))).toBe(beforeRoom);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-3] write without an open room applies to the file`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const base = sample('solo');
      await writeModel(archjsonDir, 'solo', base, HUMAN.id);
      const next = nextDoc(base, 'solo-next');
      const res = await applyModelWrite(deps, {
        modelId: 'solo',
        project: next,
        principal: HUMAN,
        auditAction: 'put',
        auditSource: 'api',
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.applied).toBe('file');
        expect(res.revision).toBe(revisionOfProject(next));
      }
      const opened = await readModel(archjsonDir, 'solo');
      expect(opened).not.toBeNull();
      expect(opened!.name).toBe('solo-next');
      expect(opened!.elements.some((e) => e.id === 'el-c')).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-4] accept and HTTP import persist equal documents with one history and one audit each`, async () => {
    const { dir, archjsonDir, deps } = await setup();
    try {
      const base = sample('twin');
      await writeModel(archjsonDir, 'accept-copy', base, HUMAN.id);
      await writeModel(archjsonDir, 'import-copy', base, HUMAN.id);

      const revision = (await modelRevision(archjsonDir, 'accept-copy'))!;
      const proposal = await createProposal(archjsonDir, {
        modelId: 'accept-copy',
        baseRevision: revision,
        operations: [
          { op: 'add_element', tempId: 't1', type: 'SYSTEM_SOFTWARE', name: 'Cache' },
        ],
        provenance: {
          principal: { kind: 'agent', id: 'bot' },
          client: { name: 'bot', version: '1.0' },
          transport: 'http',
          createdAt: new Date().toISOString(),
          source: { kind: 'agent' },
          reason: 'ac4',
        },
        status: 'pending',
      });
      const decide = await decideProposal(
        { archjsonDir, policy: createPolicyEngine({ mode: 'allow-all' }), audit: deps.audit },
        HUMAN,
        'accept-copy',
        proposal.id,
        'accept',
      );
      expect(decide.ok).toBe(true);
      if (!decide.ok || !decide.project) throw new Error('accept failed');

      const imported = await applyModelWrite(deps, {
        modelId: 'import-copy',
        project: decide.project,
        principal: HUMAN,
        auditAction: 'import',
        auditSource: 'api',
      });
      expect(imported.ok).toBe(true);

      const a = await readModel(archjsonDir, 'accept-copy');
      const b = await readModel(archjsonDir, 'import-copy');
      expect(a).not.toBeNull();
      expect(b).not.toBeNull();
      expect(stringifyArchProject(a!)).toBe(stringifyArchProject(b!));

      const histA = await listHistoryWithDiffs(archjsonDir, 'accept-copy');
      const histB = await listHistoryWithDiffs(archjsonDir, 'import-copy');
      // Initial writeModel + one write-path apply each.
      expect(histA.length).toBe(2);
      expect(histB.length).toBe(2);

      const audit = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
      const lines = audit.trim().split('\n').map((l) => JSON.parse(l) as { action: string; result: string });
      expect(lines.some((r) => r.action === 'apply_proposal' && r.result === 'allow')).toBe(true);
      expect(lines.some((r) => r.action === 'import' && r.result === 'allow')).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-5] export over HTTP returns valid archjson, markdown with the view name, and a non-empty PNG`, async () => {
    const { dir, archjsonDir } = await setup();
    try {
      const base = sample('export-me');
      await writeModel(archjsonDir, 'export-me', base, HUMAN.id);
      const server: Server = createServer(async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const format = url.searchParams.get('format') as ExportFormat;
        const exported = await buildModelExport(archjsonDir, 'export-me', format, url.searchParams.get('view'), FONTS_DIR);
        if (!exported.ok) {
          res.writeHead(exported.status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(exported.error));
          return;
        }
        res.writeHead(200, { 'Content-Type': exported.contentType });
        res.end(exported.body);
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const port = (server.address() as AddressInfo).port;
      try {
        const archRes = await fetch(`http://127.0.0.1:${port}/export?format=archjson`);
        expect(archRes.status).toBe(200);
        const archText = await archRes.text();
        expect(() => loadArchProject(archText)).not.toThrow();

        const mdRes = await fetch(`http://127.0.0.1:${port}/export?format=markdown&view=default`);
        expect(mdRes.status).toBe(200);
        const md = await mdRes.text();
        expect(md).toContain('Default');

        const pngRes = await fetch(`http://127.0.0.1:${port}/export?format=png&view=default`);
        expect(pngRes.status).toBe(200);
        const png = Buffer.from(await pngRes.arrayBuffer());
        expect(png.byteLength).toBeGreaterThan(100);
        expect(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
