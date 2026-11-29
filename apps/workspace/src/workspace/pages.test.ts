// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deletePage, HOME_PAGE_SLUG, listPages, writePage } from './pages.js';

describe('pages', () => {
  it('deletes a page and prunes empty parent dirs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arch-pages-'));
    await writePage(dir, 'guides/overview', '# Overview\n');
    expect(await listPages(dir)).toEqual([{ slug: 'guides/overview', title: 'Overview' }]);

    const ok = await deletePage(dir, 'guides/overview');
    expect(ok).toBe(true);
    expect(await listPages(dir)).toEqual([]);

    await expect(readFile(join(dir, 'guides'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('refuses to delete the home page', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arch-pages-'));
    await writePage(dir, HOME_PAGE_SLUG, '# Home\n');
    await expect(deletePage(dir, HOME_PAGE_SLUG)).rejects.toThrow(/home page/i);
    expect(await listPages(dir)).toEqual([{ slug: HOME_PAGE_SLUG, title: 'Home' }]);
  });

  it('returns false for a missing page', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arch-pages-'));
    await mkdir(dir, { recursive: true });
    expect(await deletePage(dir, 'missing')).toBe(false);
  });

  it('writes nested pages', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arch-pages-'));
    await writePage(dir, 'a/b', '# Nested');
    const md = await readFile(join(dir, 'a/b.md'), 'utf8');
    expect(md).toContain('# Nested');
  });
});
