// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, readdir, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { isUnderDir, pageFilePath } from './paths.js';

export const HOME_PAGE_SLUG = 'index';

export type PageListItem = {
  slug: string;
  title: string;
};

async function walkMd(dir: string, base: string, acc: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      await walkMd(full, base, acc);
    } else if (ent.isFile() && ent.name.endsWith('.md')) {
      const rel = relative(base, full).replace(/\\/g, '/');
      acc.push(rel.replace(/\.md$/i, ''));
    }
  }
}

export function titleFromMarkdown(md: string, slug: string): string {
  const m = md.match(/^#\s+(.+)$/m);
  if (m?.[1]) return m[1]!.trim();
  const leaf = slug.split('/').pop() ?? slug;
  return leaf.replace(/[-_]/g, ' ');
}

export async function listPages(pagesDir: string): Promise<PageListItem[]> {
  const slugs: string[] = [];
  await walkMd(pagesDir, pagesDir, slugs);
  slugs.sort();
  const out: PageListItem[] = [];
  for (const slug of slugs) {
    const path = pageFilePath(pagesDir, slug);
    if (!path) continue;
    try {
      const md = await readFile(path, 'utf8');
      out.push({ slug, title: titleFromMarkdown(md, slug) });
    } catch {
      out.push({ slug, title: slug });
    }
  }
  return out;
}

export async function readPage(
  pagesDir: string,
  slug: string,
): Promise<{ slug: string; title: string; markdown: string } | null> {
  const path = pageFilePath(pagesDir, slug);
  if (!path) return null;
  try {
    const markdown = await readFile(path, 'utf8');
    return { slug, title: titleFromMarkdown(markdown, slug), markdown };
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') return null;
    throw e;
  }
}

export async function writePage(pagesDir: string, slug: string, markdown: string): Promise<void> {
  const path = pageFilePath(pagesDir, slug);
  if (!path) throw new Error(`Invalid page slug: ${slug}`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, markdown.endsWith('\n') ? markdown : `${markdown}\n`, 'utf8');
}

async function removeEmptyPageDirs(pagesDir: string, filePath: string): Promise<void> {
  const root = resolve(pagesDir);
  let dir = dirname(filePath);
  while (isUnderDir(root, dir)) {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      break;
    }
    if (entries.length > 0) break;
    try {
      await rmdir(dir);
    } catch {
      break;
    }
    dir = dirname(dir);
  }
}

export async function deletePage(pagesDir: string, slug: string): Promise<boolean> {
  const normalized = slug.replace(/^\/+/, '').replace(/\.md$/i, '');
  if (normalized === HOME_PAGE_SLUG) {
    throw new Error('Cannot delete the home page');
  }
  const path = pageFilePath(pagesDir, slug);
  if (!path) return false;
  try {
    await unlink(path);
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') return false;
    throw e;
  }
  await removeEmptyPageDirs(pagesDir, path);
  return true;
}

export async function ensureDefaultIndex(pagesDir: string): Promise<void> {
  const existing = await readPage(pagesDir, 'index');
  if (existing) return;
  await writePage(
    pagesDir,
    'index',
    [
      '# Welcome',
      '',
      'Welcome. Edit this page, link to others with `[[Page Name]]`, embed a diagram view with `![[model-id:view-id]]`, or link an element with `[[el:element-id]]`.',
      '',
      'Open a model from the left nav to edit the live canvas.',
      '',
    ].join('\n'),
  );
}
