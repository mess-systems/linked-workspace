// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Stable, readable model ids (lw-chg-010-stable-ids-structured-errors,
 * LW-FR-AGT-019): `<templateId>-<slug of the model name>`. The slug is the
 * model name lowercased, with every run of characters outside [a-z0-9]
 * replaced by one `-` and leading or trailing `-` removed. When the slug is
 * empty (for example a name only in Cyrillic or Chinese), the slug is
 * `model-<n>` with the lowest free `n`.
 */
import { listModels } from './models.js';

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Compute a stable model id for a new model: `<templateId>-<slug>`. When the
 * slug is empty, uses `model-<n>` with the lowest free `n`. When the
 * resulting id is already taken (same name), appends `-2`, `-3`, ... so the
 * id stays unique while remaining readable.
 */
export async function stableModelId(
  archjsonDir: string,
  templateId: string,
  modelName: string,
): Promise<string> {
  const slug = slugify(modelName);
  const existing = new Set((await listModels(archjsonDir)).map((m) => m.id));
  if (slug === '') {
    let n = 1;
    while (existing.has(`${templateId}-model-${n}`)) n++;
    return `${templateId}-model-${n}`;
  }
  let candidate = `${templateId}-${slug}`;
  let n = 2;
  while (existing.has(candidate)) {
    candidate = `${templateId}-${slug}-${n}`;
    n++;
  }
  return candidate;
}

/** Case-insensitive duplicate-name check: name.trim().toLocaleLowerCase(). */
export async function findDuplicateName(
  archjsonDir: string,
  name: string,
): Promise<{ id: string; name: string } | null> {
  const needle = name.trim().toLocaleLowerCase();
  for (const m of await listModels(archjsonDir)) {
    if (m.name.trim().toLocaleLowerCase() === needle) return { id: m.id, name: m.name };
  }
  return null;
}
