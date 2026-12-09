// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-10: model templates shipped as data under apps/workspace/templates/.
 * Each template dir holds <lang>.archjson files with identical structure and
 * stable ids; names are localized per file. Instantiation creates a real model
 * through the one write path (lw-chg-012).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Principal } from '@linked-workspace/arch-access';
import { loadArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { stableModelId, findDuplicateName } from './model-ids.js';
import { duplicateName } from './errors.js';
import { applyModelWrite, type WritePathDeps, type WritePathOk } from './write-path.js';

export type TemplateInfo = { id: string; name: string };

/** Typed error thrown by instantiateTemplate; carries a WorkspaceError body. */
export class TemplateInstantiateError extends Error {
  readonly workspaceError: ReturnType<typeof duplicateName>;
  constructor(workspaceError: ReturnType<typeof duplicateName>) {
    super(workspaceError.message);
    this.name = 'TemplateInstantiateError';
    this.workspaceError = workspaceError;
  }
}

const SUPPORTED_LANGS = new Set(['en', 'ru', 'zh-CN']);

function normalizeLang(lang: string | null | undefined): string {
  const l = (lang ?? 'en').trim();
  return SUPPORTED_LANGS.has(l) ? l : 'en';
}

/** Read one template's `<lang>.archjson` (en fallback); null when absent. Exported for lw-chg-014 model_create proposals. */
export async function readTemplateProject(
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
 * the template / locale file does not exist.
 *
 * lw-chg-010 rework: `name` is optional. With a name, a strict duplicate check
 * rejects the call (throws TemplateInstantiateError with DUPLICATE_NAME). Without
 * a name, the template name is used; if it is taken, the first free
 * "<name> 2", "<name> 3", ... is used. The id is derived from the final name:
 * `<templateId>-<slug of the final name>`.
 */
export async function instantiateTemplate(
  templatesDir: string,
  writeDeps: WritePathDeps,
  id: string,
  lang: string,
  principal: Principal,
  name?: string,
): Promise<(WritePathOk & { id: string }) | null> {
  const archjsonDir = writeDeps.archjsonDir;
  const project = await readTemplateProject(templatesDir, id, lang);
  if (!project) return null;
  let finalName = name?.trim() || project.name;
  if (name !== undefined && name.trim().length > 0) {
    // Strict duplicate check when the caller supplies a name.
    const dup = await findDuplicateName(archjsonDir, finalName);
    if (dup) throw new TemplateInstantiateError(duplicateName(dup));
  } else {
    // Without a caller name: first free "<name>", "<name> 2", ...
    const dup = await findDuplicateName(archjsonDir, finalName);
    if (dup) {
      let n = 2;
      while (await findDuplicateName(archjsonDir, `${finalName} ${n}`)) n++;
      finalName = `${finalName} ${n}`;
    }
  }
  const projectWithName: ArchProject = { ...project, name: finalName };
  const modelId = await stableModelId(archjsonDir, id, finalName);
  const written = await applyModelWrite(writeDeps, {
    modelId,
    project: projectWithName,
    principal,
    auditAction: 'template.instantiate',
    auditSource: 'api',
  });
  if (!written.ok) throw new Error(written.error.message);
  return { ...written, id: modelId };
}
