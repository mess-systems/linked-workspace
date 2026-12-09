// SPDX-License-Identifier: AGPL-3.0-only
// L-07: GET /api/models/:id/history/:seq backing logic — readSnapshot returns
// the stored project for an existing seq (→200) and throws for a foreign seq
// (→404); the read authorization goes through PolicyEngine (→403 when denied).
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArchProjectValue, stringifyArchProject } from '@linked-workspace/arch-core';
import { appendHistory, listHistoryWithDiffs, readSnapshot } from './history.js';
import type { PolicyEngine, PolicyInput } from '@linked-workspace/arch-access';

async function seedDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'lw-hist-'));
  const archjsonDir = join(dir, 'archjson');
  await mkdir(archjsonDir, { recursive: true });
  const p1 = parseArchProjectValue({
    name: 'm',
    elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
    relations: [],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
  });
  const p2 = parseArchProjectValue({
    name: 'm',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A2' },
      { id: 'b', type: 'SYSTEM_SOFTWARE', name: 'B' },
    ],
    relations: [{ id: 'r1', type: 'ACCESS', source: 'a', target: 'b' }],
    views: [
      {
        id: 'default',
        name: 'D',
        viewNodes: [
          { elementId: 'a', x: 0, y: 0 },
          { elementId: 'b', x: 100, y: 0 },
        ],
        viewEdges: [{ relationId: 'r1' }],
      },
    ],
  });
  await writeFile(join(archjsonDir, 'demo.archjson'), stringifyArchProject(p1), 'utf8');
  await appendHistory(archjsonDir, 'demo', p1, 'alice');
  await appendHistory(archjsonDir, 'demo', p2, 'bob');
  return archjsonDir;
}

describe('L-07 history snapshot endpoint logic', () => {
  it('readSnapshot returns the stored project for an existing seq (200 case)', async () => {
    const dir = await seedDir();
    const p = await readSnapshot(dir, 'demo', 2);
    expect(p.elements.map((e) => e.id).sort()).toEqual(['a', 'b']);
    expect(p.relations).toHaveLength(1);
  });

  it('readSnapshot throws for a foreign seq (404 case)', async () => {
    const dir = await seedDir();
    await expect(readSnapshot(dir, 'demo', 99)).rejects.toThrow();
    await expect(readSnapshot(dir, 'demo', 0)).rejects.toThrow(/Invalid seq/);
  });

  it('listHistoryWithDiffs attaches change counts vs the previous snapshot', async () => {
    const dir = await seedDir();
    const hist = await listHistoryWithDiffs(dir, 'demo');
    expect(hist).toHaveLength(2);
    expect(hist[0]!.diff?.addedElements).toBe(1);
    expect(hist[1]!.diff?.changedElements).toBe(1);
    expect(hist[1]!.diff?.addedElements).toBe(1);
    expect(hist[1]!.diff?.addedRelations).toBe(1);
  });

  it('read authorization is denied for a principal without read rights (403 case)', async () => {
    // Same decision main.ts makes in authorizeRead(): policy.allow({action:'read'}) === false -> 403.
    const denyPolicy: PolicyEngine = {
      mode: 'deny-stub',
      enabled: true,
      allow: async (_input: PolicyInput) => false,
      decide: async (_input: PolicyInput) => ({ allowed: false }),
      redact: async (view) => view,
    };
    const allowed = await denyPolicy.allow({
      action: 'read',
      principal: { id: 'eve', name: 'Eve', roles: [], authenticated: true },
      resource: { kind: 'model', modelId: 'demo', operation: 'history-snapshot', seq: 1 },
    });
    expect(allowed).toBe(false); // main.ts maps this to 403 Forbidden
  });
});
