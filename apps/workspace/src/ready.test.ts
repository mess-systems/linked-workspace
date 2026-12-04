// SPDX-License-Identifier: AGPL-3.0-only
// LW-NFR-OPS-005/008: /ready returns 200 when data dir is open and all models
// pass the schema; 503 with file paths when a model fails validation.
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadArchProject, stringifyArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';

/** Replicates the /ready logic from main.ts for testing. */
async function readyStatus(archjsonDir: string, pagesDir: string): Promise<{ status: number; body: unknown }> {
  const { existsSync } = await import('node:fs');
  const { readdir, readFile } = await import('node:fs/promises');
  const dirReady = existsSync(archjsonDir) && existsSync(pagesDir);
  if (!dirReady) return { status: 503, body: { status: 'not-ready', dataDir: archjsonDir } };
  const errors: string[] = [];
  const entries = await readdir(archjsonDir);
  for (const name of entries) {
    if (!name.endsWith('.archjson')) continue;
    const filePath = `${archjsonDir}/${name}`;
    try {
      loadArchProject(await readFile(filePath, 'utf8'));
    } catch (e) {
      errors.push(`${filePath}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (errors.length > 0) return { status: 503, body: { status: 'not-ready', errors } };
  return { status: 200, body: { status: 'ready', dataDir: archjsonDir } };
}

describe('LW-NFR-OPS-005/008 /ready', () => {
  it('returns 503 when the data dir does not exist', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ready-'));
    const res = await readyStatus(join(dir, 'nope'), join(dir, 'nope2'));
    expect(res.status).toBe(503);
  });

  it('returns 200 when all models pass the schema', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ready-'));
    const archjsonDir = join(dir, 'archjson');
    const pagesDir = join(dir, 'pages');
    await mkdir(archjsonDir, { recursive: true });
    await mkdir(pagesDir, { recursive: true });
    const model = parseArchProjectValue({
      name: 'm',
      elements: [{ id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }], viewEdges: [] }],
    });
    await writeFile(join(archjsonDir, 'm.archjson'), stringifyArchProject(model), 'utf8');
    const res = await readyStatus(archjsonDir, pagesDir);
    expect(res.status).toBe(200);
  });

  it('returns 503 with the file path when a model fails the schema', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ready-'));
    const archjsonDir = join(dir, 'archjson');
    const pagesDir = join(dir, 'pages');
    await mkdir(archjsonDir, { recursive: true });
    await mkdir(pagesDir, { recursive: true });
    await writeFile(join(archjsonDir, 'broken.archjson'), '{"name":"x","elements":[],"relations":[],"views":[]}', 'utf8');
    const res = await readyStatus(archjsonDir, pagesDir);
    expect(res.status).toBe(503);
    const body = res.body as { errors: string[] };
    expect(body.errors[0]).toContain('broken.archjson');
  });
});
