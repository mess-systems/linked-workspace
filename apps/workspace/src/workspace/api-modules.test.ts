// SPDX-License-Identifier: AGPL-3.0-only
// API module tests: search (LW-FR-WIK-004), comments (LW-FR-REV-001),
// quality (LW-FR-DAT-003), lineage/chain (LW-FR-DAT-004/006).
import { describe, expect, it, beforeEach } from 'vitest';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringifyArchProject, parseArchProjectValue } from '@linked-workspace/arch-core';
import { searchWorkspace } from './search.js';
import { listComments, addComment, deleteComment } from './comments.js';
import { qualityReport } from './quality.js';
import { relationChain, lineageExport } from './lineage.js';

async function setupWorkspace() {
  const dir = await mkdtemp(join(tmpdir(), 'api-'));
  const archjsonDir = join(dir, 'archjson');
  const pagesDir = join(dir, 'pages');
  await mkdir(archjsonDir, { recursive: true });
  await mkdir(pagesDir, { recursive: true });
  const model = parseArchProjectValue({
    name: 'demo',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'Alpha Service' },
      { id: 'b', type: 'DATA_OBJECT', name: 'Beta DB', description: 'database' },
    ],
    relations: [{ id: 'r1', type: 'ACCESS', source: 'a', target: 'b' }],
    views: [{ id: 'default', name: 'D', viewNodes: [{ elementId: 'a', x: 0, y: 0 }, { elementId: 'b', x: 100, y: 0 }], viewEdges: [{ relationId: 'r1' }] }],
  });
  await writeFile(join(archjsonDir, 'demo.archjson'), stringifyArchProject(model), 'utf8');
  await writeFile(join(pagesDir, 'index.md'), '# Home\nSee [[Alpha Service]].\n', 'utf8');
  return { dir, archjsonDir, pagesDir, model };
}

describe('LW-FR-WIK-004 searchWorkspace', () => {
  it('finds element by name and page by title', async () => {
    const { archjsonDir, pagesDir } = await setupWorkspace();
    const res = await searchWorkspace(archjsonDir, pagesDir, 'alpha');
    expect(res.elements.some((e) => e.elementId === 'a' && e.name === 'Alpha Service')).toBe(true);
    const res2 = await searchWorkspace(archjsonDir, pagesDir, 'home');
    expect(res2.pages.some((p) => p.slug === 'index')).toBe(true);
  });

  it('empty query returns empty result, not error', async () => {
    const { archjsonDir, pagesDir } = await setupWorkspace();
    const res = await searchWorkspace(archjsonDir, pagesDir, '');
    expect(res.pages).toEqual([]);
    expect(res.elements).toEqual([]);
  });
});

describe('LW-FR-REV-001 comments', () => {
  it('add, list, delete comment; model file untouched', async () => {
    const { archjsonDir, model } = await setupWorkspace();
    const c = await addComment(archjsonDir, 'demo', 'element', 'a', 'alice', 'looks good');
    expect(c.id).toBeTruthy();
    const list = await listComments(archjsonDir, 'demo');
    expect(list).toHaveLength(1);
    expect(list[0]!.text).toBe('looks good');
    const ok = await deleteComment(archjsonDir, 'demo', c.id);
    expect(ok).toBe(true);
    expect(await listComments(archjsonDir, 'demo')).toHaveLength(0);
    // model unchanged by comments
    const { readFile } = await import('node:fs/promises');
    const raw = await readFile(join(archjsonDir, 'demo.archjson'), 'utf8');
    expect(raw).toBe(stringifyArchProject(model));
  });
});

describe('LW-FR-DAT-003 qualityReport', () => {
  it('lists elements without description', async () => {
    const { model } = await setupWorkspace();
    const report = qualityReport(model);
    expect(report.missingDescription).toContain('a');
    expect(report.missingDescription).not.toContain('b');
    expect(report.unknownType).toEqual([]);
  });
});

describe('LW-FR-DAT-004/006 relationChain + lineageExport', () => {
  it('chain lists in/out relations for the middle element', async () => {
    const { model } = await setupWorkspace();
    const chain = relationChain(model, 'a');
    expect(chain).toHaveLength(1);
    expect(chain[0]!.direction).toBe('out');
    expect(chain[0]!.otherElementId).toBe('b');
  });

  it('lineage export includes external dataset key when present', async () => {
    const { model } = await setupWorkspace();
    const withKey = parseArchProjectValue({
      ...model,
      elements: [{ ...model.elements[0]!, properties: { 'external:dataset': 'ds-123' } }, model.elements[1]!],
    });
    const lineage = lineageExport(withKey);
    expect(lineage.find((l) => l.elementId === 'a')!.externalDatasetKey).toBe('ds-123');
    expect(lineage.find((l) => l.elementId === 'b')!.externalDatasetKey).toBeUndefined();
  });
});
