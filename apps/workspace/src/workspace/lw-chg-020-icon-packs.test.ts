// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-020-canvas-type-icons: server-side pack loader. Valid packs load,
 * invalid manifests (including missing license/source, AC-5) are skipped
 * with a warning and never crash startup (AC-1); a second pack directory is
 * data-only (AC-4). Tests carry [lw-chg-020-canvas-type-icons/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIconPacks, packSummaries } from './icon-packs.js';

const CHANGE = 'lw-chg-020-canvas-type-icons';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#d946ef"/></svg>';

async function makePack(root: string, dir: string, manifest: unknown, assets: Record<string, string> = { 'a.svg': SVG }): Promise<void> {
  const packDir = join(root, dir);
  await mkdir(packDir, { recursive: true });
  await writeFile(join(packDir, 'manifest.json'), JSON.stringify(manifest), 'utf8');
  for (const [name, content] of Object.entries(assets)) await writeFile(join(packDir, name), content, 'utf8');
}

const VALID = {
  id: 'pack-a',
  name: 'Pack A',
  license: 'MIT',
  source: 'https://example.com/pack-a',
  entries: [{ provider: 'acme', kind: 'compute', asset: 'a.svg' }],
};

describe(`${CHANGE} pack loader`, () => {
  it(`[${CHANGE}/AC-1] a valid pack loads with its assets; a missing packs dir loads nothing without warnings`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'lw-020-'));
    try {
      await makePack(root, 'pack-a', VALID);
      const res = await loadIconPacks(root);
      expect(res.warnings).toEqual([]);
      expect(res.packs.length).toBe(1);
      expect(res.packs[0]!.manifest.id).toBe('pack-a');
      expect(res.packs[0]!.assets['a.svg']).toContain('<svg');
      const empty = await loadIconPacks(join(root, 'does-not-exist'));
      expect(empty.packs).toEqual([]);
      expect(empty.warnings).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-5] a manifest without license or source is skipped with a warning, startup continues`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'lw-020-'));
    try {
      const { license: _l, ...noLicense } = VALID;
      await makePack(root, 'pack-a', noLicense);
      await makePack(root, 'pack-b', { ...VALID, id: 'pack-b', source: 'not-a-url' });
      await makePack(root, 'pack-c', VALID); // id/dir mismatch
      const res = await loadIconPacks(root);
      expect(res.packs).toEqual([]);
      expect(res.warnings.length).toBe(3);
      expect(res.warnings.join('\n')).toContain('license');
      expect(res.warnings.join('\n')).toContain('does not match the directory name');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-1] a pack whose asset file is missing is skipped with a warning`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'lw-020-'));
    try {
      await makePack(root, 'pack-a', VALID, {}); // no a.svg written
      const res = await loadIconPacks(root);
      expect(res.packs).toEqual([]);
      expect(res.warnings.join('\n')).toContain('missing asset');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-1] no vendor names are hardcoded in renderer or client sources (packs are data)`, async () => {
    const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
    const dirs = [
      join(repoRoot, 'packages/arch-render/src/editor'),
      join(repoRoot, 'apps/workspace/src/client'),
    ];
    const offenders: string[] = [];
    const scan = async (dir: string): Promise<void> => {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) await scan(p);
        else if (e.name.endsWith('.ts') && !e.name.endsWith('.test.ts')) {
          const text = await readFile(p, 'utf8');
          if (/fixturecloud/i.test(text)) offenders.push(p);
        }
      }
    };
    for (const d of dirs) await scan(d);
    expect(offenders).toEqual([]);
  });

  it(`[${CHANGE}/AC-4] adding a second pack directory is data-only: both load, summaries carry license+source`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'lw-020-'));
    try {
      await makePack(root, 'pack-a', VALID);
      await makePack(root, 'pack-b', { ...VALID, id: 'pack-b', name: 'Pack B', license: 'Apache-2.0', source: 'https://example.com/pack-b' });
      const res = await loadIconPacks(root);
      expect(res.packs.map((p) => p.manifest.id).sort()).toEqual(['pack-a', 'pack-b']);
      const summaries = packSummaries(res.packs);
      expect(summaries.find((s) => s.id === 'pack-b')).toMatchObject({ license: 'Apache-2.0', source: 'https://example.com/pack-b' });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-4] the fixture pack stays out of the shipped public packs dir`, async () => {
    const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
    const packsDir = join(repoRoot, 'apps/workspace/public/icons/packs');
    for (const e of await readdir(packsDir, { withFileTypes: true })) {
      expect(e.name).not.toBe('fixture-vendor');
      if (e.isDirectory()) {
        const manifest = JSON.parse(await readFile(join(packsDir, e.name, 'manifest.json'), 'utf8')) as { id?: string };
        expect(manifest.id).not.toBe('fixture-vendor');
      }
    }
  });
});
