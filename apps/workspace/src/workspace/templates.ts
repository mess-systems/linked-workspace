// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-10: model templates shipped as data under apps/workspace/templates/.
 * Each template dir holds <lang>.archjson files with identical structure and
 * stable ids; names are localized per file. Instantiation creates a real model
 * via the same writeModel path as any other save.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { writeModel } from './models.js';
import { stableModelId, findDuplicateName } from './model-ids.js';
import { duplicateName, type WorkspaceError } from './errors.js';

export type TemplateInfo = { id: string; name: string };

const SUPPORTED_LANGS = new Set(['en', 'ru', 'zh-CN']);

function normalizeLang(lang: string | null | undefined): string {
  const l = (lang ?? 'en').trim();
  return SUPPORTED_LANGS.has(l) ? l : 'en';
}

async function readTemplateProject(
  templatesDir: string,
  id: string,
  lang: string,
): Promise<ArchProject | null> {
  // Path traversal guard: template id must be a plain directory name.
  if (!/^[A-Za-z0-9._-]+$/.test(id)) return null;
  const dir = join(templatesDir, id);
  for (const candidate of [normalizeLang(lang), 'en']) {
    try {
      const raw = await readFile(join(dir, `${candidate}.archjson`), 'utf8');
      return loadArchProject(raw);
    } catch {
      // try next locale / fall through to null
    }
  }
  return null;
}

/** List available templates with a localized display name for each. */
export async function listTemplates(templatesDir: string, lang: string): Promise<TemplateInfo[]> {
  let entries: string[] = [];
  try {
    entries = await readdir(templatesDir, { withFileTypes: true })
      .then((ds) => ds.filter((d) => d.isDirectory()).map((d) => d.name));
  } catch {
    return [];
  }
  const out: TemplateInfo[] = [];
  for (const id of entries.sort()) {
    const project = await readTemplateProject(templatesDir, id, lang);
    if (project) out.push({ id, name: project.name });
  }
  return out;
}

/**
 * Create a new model from a template. Returns the new model id, or null when
 * the template / locale file does not exist. Throws a WorkspaceError-shaped
 * Error with code DUPLICATE_NAME when the model name already exists.
 * The id is stable and readable: `<templateId>-<slug of the model name>`
 * (lw-chg-010-stable-ids-structured-errors).
 */
export async function instantiateTemplate(
  templatesDir: string,
  archjsonDir: string,
  id: string,
  lang: string,
  principalId: string,
): Promise<string | null> {
  const project = await readTemplateProject(templatesDir, id, lang);
  if (!project) return null;
  const dup = await findDuplicateName(archjsonDir, project.name);
  if (dup) {
    const err = duplicateName(dup) as WorkspaceError & Error;
    (err as Error).name = 'WorkspaceError';
    (err as Error).message = err.message;
    Object.assign(err, { code: err.code });
    throw Object.assign(new Error(err.message), { workspaceError: err });
  }
  const modelId = await stableModelId(archjsonDir, id, project.name);
  await writeModel(archjsonDir, modelId, project, principalId);
  return modelId;
}
