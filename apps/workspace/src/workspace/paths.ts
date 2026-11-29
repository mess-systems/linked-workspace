// SPDX-License-Identifier: AGPL-3.0-only
import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';

/** Reject path traversal; return absolute path under `root` or null. */
export function safeJoinUnder(root: string, relPath: string): string | null {
  const cleaned = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!cleaned || cleaned.includes('\0') || cleaned.split('/').some((p) => p === '..')) {
    return null;
  }
  const full = normalize(join(root, cleaned));
  const rel = relative(root, full);
  if (rel.startsWith('..') || isAbsolute(rel)) return null;
  return full;
}

/** Model id → `archjsonDir/<id>.archjson` */
export function modelFilePath(archjsonDir: string, modelId: string): string | null {
  if (!/^[A-Za-z0-9._-]+$/.test(modelId)) return null;
  return resolve(archjsonDir, `${modelId}.archjson`);
}

/** Page slug like `index` or `guides/overview` → `pagesDir/<slug>.md` */
export function pageFilePath(pagesDir: string, slug: string): string | null {
  const normalized = slug.replace(/^\/+/, '').replace(/\\/g, '/').replace(/\.md$/i, '');
  if (!normalized || normalized.includes('..')) return null;
  if (!/^[A-Za-z0-9._/-]+$/.test(normalized)) return null;
  const parts = normalized.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return null;
  return safeJoinUnder(pagesDir, `${normalized}.md`);
}

export function isUnderDir(dir: string, filePath: string): boolean {
  const rel = relative(dir, filePath);
  return rel !== '' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}
