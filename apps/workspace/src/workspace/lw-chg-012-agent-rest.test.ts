// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-012 AC-6 and AC-7: agent REST callers without the UI session cookie
 * are refused. Real HTTP against a short-lived workspace process.
 */
import { describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { createProposal, modelRevision } from './proposals.js';
import { writeModel } from './models.js';

const CHANGE = 'lw-chg-012-one-write-path';
const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../../../..');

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

async function withServer(
  dataDir: string,
  fn: (base: string) => Promise<void>,
): Promise<void> {
  const port = await freePort();
  const archjsonDir = join(dataDir, 'archjson');
  await mkdir(archjsonDir, { recursive: true });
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
    await fn(`http://127.0.0.1:${port}`);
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
      await withServer(dataDir, async (base) => {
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
        const auditLines = (await readFile(join(REPO_ROOT, '.audit', 'audit.jsonl'), 'utf8'))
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
      await withServer(dataDir, async (base) => {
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
        const auditLines = (await readFile(join(REPO_ROOT, '.audit', 'audit.jsonl'), 'utf8'))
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
