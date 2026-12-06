// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-012-one-write-path acceptance tests for the shared write path
 * (AC-2, AC-3, AC-4) and HTTP export (AC-5). Driven over real HTTP against a
 * short-lived workspace process (If-Match, PUT, import, export routes in
 * main.ts). UI scenarios AC-1 and AC-8 are Playwright e2e.
 */
import { describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadArchProject,
  parseArchProjectValue,
  stringifyArchProject,
  type ArchProject,
} from '@linked-workspace/arch-core';
import { createProposal, modelRevision, revisionOfProject } from './proposals.js';
import { listHistoryWithDiffs } from './history.js';
import { readModel, writeModel } from './models.js';

const CHANGE = 'lw-chg-012-one-write-path';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');
const STALE_REVISION = 'sha256:0000000000000000000000000000000000000000000000000000000000000000';

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      if (!addr || typeof addr === 'string') {
        s.close();
        reject(new Error('no port'));
        return;
      }
      const port = addr.port;
      s.close(() => resolve(port));
    });
  });
}

async function waitReady(port: number): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/ready`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server not ready');
}

/** GET / so Set-Cookie lw_ui is issued; return Cookie header value. */
async function uiSessionCookie(base: string): Promise<string> {
  const res = await fetch(`${base}/`);
  expect(res.ok).toBe(true);
  const raw = res.headers.getSetCookie?.() ?? [];
  const fromList = raw.find((c) => c.startsWith('lw_ui='));
  if (fromList) {
    return fromList.split(';')[0]!;
  }
  const single = res.headers.get('set-cookie');
  expect(single, 'expected lw_ui Set-Cookie on editor page').toBeTruthy();
  const match = single!.match(/lw_ui=[^;]+/);
  expect(match).toBeTruthy();
  return match![0]!;
}

async function withServer(
  dataDir: string,
  fn: (base: string, cookie: string) => Promise<void>,
): Promise<void> {
  const port = await freePort();
  await mkdir(join(dataDir, 'archjson'), { recursive: true });
  await mkdir(join(dataDir, 'pages'), { recursive: true });
  const child: ChildProcess = spawn('bun', ['apps/workspace/src/main.ts'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      AUTH_MODE: 'no-auth',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await waitReady(port);
    const base = `http://127.0.0.1:${port}`;
    const cookie = await uiSessionCookie(base);
    await fn(base, cookie);
  } finally {
    child.kill('SIGTERM');
    await new Promise<void>((resolve) => {
      const t = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 3000);
      child.on('exit', () => {
        clearTimeout(t);
        resolve();
      });
    });
  }
}

/** Open a room over WebSocket so the process hydrates the Y.Doc. */
async function openRoom(base: string, modelId: string): Promise<WebSocket> {
  const url = new URL(base);
  const ws = new WebSocket(`ws://${url.host}/${encodeURIComponent(modelId)}`);
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('ws open timeout')), 10_000);
    ws.addEventListener('open', () => {
      clearTimeout(t);
      resolve();
    });
    ws.addEventListener('error', (ev) => {
      clearTimeout(t);
      reject(ev);
    });
  });
  // Allow hydrateRoomFromDisk to finish before writes.
  await new Promise((r) => setTimeout(r, 300));
  return ws;
}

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

describe(`${CHANGE} write path`, () => {
  it(`[${CHANGE}/AC-2] stale If-Match is refused and file and room stay unchanged`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-012-ac2-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const base = sample('m');
      await writeModel(archjsonDir, 'm', base, 'seed');
      const current = revisionOfProject(base);
      const beforeFile = await readFile(join(archjsonDir, 'm.archjson'), 'utf8');

      await withServer(dataDir, async (httpBase, cookie) => {
        const ws = await openRoom(httpBase, 'm');
        try {
          const stale = await fetch(`${httpBase}/api/models/m`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Cookie: cookie,
              'If-Match': STALE_REVISION,
            },
            body: stringifyArchProject(nextDoc(base, 'stale-write')),
          });
          expect(stale.status).toBe(409);
          const body = (await stale.json()) as {
            code: string;
            details?: { revision?: string };
          };
          expect(body.code).toBe('CONFLICT');
          expect(body.details?.revision).toBe(current);
          expect(await readFile(join(archjsonDir, 'm.archjson'), 'utf8')).toBe(beforeFile);

          // If the stale write had mutated the open room, this If-Match would 409.
          const ok = await fetch(`${httpBase}/api/models/m`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Cookie: cookie,
              'If-Match': current,
            },
            body: stringifyArchProject(nextDoc(base, 'after-conflict')),
          });
          expect(ok.status).toBe(200);
          const okBody = (await ok.json()) as { applied: string };
          expect(okBody.applied).toBe('room');
        } finally {
          ws.close();
        }
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-3] write without an open room applies to the file`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-012-ac3-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const base = sample('solo');
      await writeModel(archjsonDir, 'solo', base, 'seed');
      const next = nextDoc(base, 'solo-next');

      await withServer(dataDir, async (httpBase, cookie) => {
        const res = await fetch(`${httpBase}/api/models/solo`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookie,
          },
          body: stringifyArchProject(next),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { applied: string; revision: string };
        expect(body.applied).toBe('file');

        const opened = await readModel(archjsonDir, 'solo');
        expect(opened).not.toBeNull();
        expect(opened!.name).toBe('solo-next');
        expect(opened!.elements.some((e) => e.id === 'el-c')).toBe(true);
        expect(body.revision).toBe(revisionOfProject(opened!));

        const get = await fetch(`${httpBase}/api/models/solo`);
        expect(get.status).toBe(200);
        const got = (await get.json()) as ArchProject;
        expect(got.name).toBe('solo-next');
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-4] accept and HTTP import persist equal documents with one history and one audit each`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-012-ac4-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const base = sample('twin');
      await writeModel(archjsonDir, 'accept-copy', base, 'seed');
      await writeModel(archjsonDir, 'import-copy', base, 'seed');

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

      await withServer(dataDir, async (httpBase, cookie) => {
        const acceptRes = await fetch(
          `${httpBase}/api/models/accept-copy/proposals/${proposal.id}/accept`,
          {
            method: 'POST',
            headers: { Cookie: cookie },
          },
        );
        expect(acceptRes.status).toBe(200);
        const accepted = (await acceptRes.json()) as { project?: ArchProject; ok?: boolean };
        expect(accepted.project ?? accepted.ok).toBeTruthy();
        const acceptedProject = accepted.project
          ?? (await readModel(archjsonDir, 'accept-copy'))!;

        const importRes = await fetch(`${httpBase}/api/models/import-copy/import`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookie,
          },
          body: stringifyArchProject(acceptedProject),
        });
        expect(importRes.status).toBe(200);
        const importBody = (await importRes.json()) as { applied: string };
        expect(importBody.applied).toBe('file');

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

        const audit = await readFile(join(REPO_ROOT, '.audit', 'audit.jsonl'), 'utf8');
        const lines = audit
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l) as { action: string; result: string; object?: string });
        expect(
          lines.some(
            (r) =>
              r.action === 'apply_proposal' &&
              r.result === 'allow' &&
              (r.object ?? '') === `proposal:${proposal.id}`,
          ),
        ).toBe(true);
        expect(
          lines.some(
            (r) =>
              r.action === 'import' &&
              r.result === 'allow' &&
              (r.object ?? '') === 'model:import-copy',
          ),
        ).toBe(true);
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-5] export over HTTP returns valid archjson, markdown with the view name, and a non-empty PNG`, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lw-012-ac5-'));
    const archjsonDir = join(dataDir, 'archjson');
    await mkdir(archjsonDir, { recursive: true });
    try {
      const base = sample('export-me');
      await writeModel(archjsonDir, 'export-me', base, 'seed');

      await withServer(dataDir, async (httpBase, cookie) => {
        const archRes = await fetch(
          `${httpBase}/api/models/export-me/export?format=archjson`,
          { headers: { Cookie: cookie } },
        );
        expect(archRes.status).toBe(200);
        const archText = await archRes.text();
        expect(() => loadArchProject(archText)).not.toThrow();

        const mdRes = await fetch(
          `${httpBase}/api/models/export-me/export?format=markdown&view=default`,
          { headers: { Cookie: cookie } },
        );
        expect(mdRes.status).toBe(200);
        const md = await mdRes.text();
        expect(md).toContain('Default');

        const pngRes = await fetch(
          `${httpBase}/api/models/export-me/export?format=png&view=default`,
          { headers: { Cookie: cookie } },
        );
        expect(pngRes.status).toBe(200);
        const png = Buffer.from(await pngRes.arrayBuffer());
        expect(png.byteLength).toBeGreaterThan(100);
        expect(
          png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
        ).toBe(true);
      });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });
});
