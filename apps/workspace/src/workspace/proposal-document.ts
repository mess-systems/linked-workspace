// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whole-document proposals (lw-chg-014-new-model-and-import-proposals,
 * LW-FR-AGT-018 / LW-FR-AGT-021): `model_create` and `import` proposals carry
 * a full .archjson document, a diff summary against the base model and a
 * rendered PNG preview of the default view.
 *
 * The document size limit is the deployment parameter LW_IMPORT_MAX_BYTES
 * (default 5 MiB); an over-limit document is refused with TOO_LARGE naming the
 * limit and creates no proposal.
 */
import { loadArchProject, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { renderArchJsonToPngBuffer } from '@linked-workspace/arch-render/headless';
import { duplicateName, makeError, type WorkspaceError } from './errors.js';
import { readModel } from './models.js';
import { findDuplicateName, stableModelId } from './model-ids.js';
import { createProposal, type DiffSummary, type Proposal, type ProposalProvenance } from './proposals.js';
import { readTemplateProject } from './templates.js';

export const DEFAULT_IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** Deployment parameter LW_IMPORT_MAX_BYTES (bytes of raw archjson text). */
export function importMaxBytes(): number {
  const raw = Number(process.env.LW_IMPORT_MAX_BYTES ?? DEFAULT_IMPORT_MAX_BYTES);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_IMPORT_MAX_BYTES;
}

/** Diff counts of two documents by id; `changed` = same id, different body. */
export function diffProjects(current: ArchProject | null, next: ArchProject): DiffSummary {
  const diff = <T extends { id: string }>(a: T[] | undefined, b: T[] | undefined): { added: number; changed: number; removed: number } => {
    const aMap = new Map((a ?? []).map((x) => [x.id, JSON.stringify(x)]));
    const bMap = new Map((b ?? []).map((x) => [x.id, JSON.stringify(x)]));
    let added = 0;
    let changed = 0;
    for (const [id, body] of bMap) {
      if (!aMap.has(id)) added++;
      else if (aMap.get(id) !== body) changed++;
    }
    let removed = 0;
    for (const id of aMap.keys()) if (!bMap.has(id)) removed++;
    return { added, changed, removed };
  };
  const e = diff(current?.elements, next.elements);
  const r = diff(current?.relations, next.relations);
  const v = diff(current?.views, next.views);
  return {
    added: { elements: e.added, relations: r.added, views: v.added },
    changed: { elements: e.changed, relations: r.changed, views: v.changed },
    removed: { elements: e.removed, relations: r.removed, views: v.removed },
  };
}

/** Parse raw archjson text into a project or throw a structured VALIDATION_FAILED. */
export function parseDocument(raw: string): ArchProject {
  try {
    return loadArchProject(raw);
  } catch (e) {
    throw makeError('VALIDATION_FAILED', `Invalid archjson document: ${e instanceof Error ? e.message : String(e)}`, {
      hint: 'Send a document that passes validate:archjson.',
    });
  }
}

/** Enforce LW_IMPORT_MAX_BYTES on the raw document text (AC-9). */
export function checkDocumentSize(raw: string): void {
  const limit = importMaxBytes();
  const bytes = Buffer.byteLength(raw, 'utf8');
  if (bytes > limit) {
    throw makeError('TOO_LARGE', `Document is ${bytes} bytes, over the limit of ${limit} bytes (LW_IMPORT_MAX_BYTES)`, {
      hint: `Reduce the document below ${limit} bytes or raise LW_IMPORT_MAX_BYTES on the deployment, then retry.`,
      details: { bytes, limit },
    });
  }
}

/** Render the default view of a document to a base64 PNG preview (null when no fontsDir). */
async function renderPreview(project: ArchProject, fontsDir: string | undefined): Promise<string | null> {
  if (!fontsDir) return null;
  try {
    const buf = await renderArchJsonToPngBuffer(stringifyArchProject(project), { fontsDir });
    return buf.toString('base64');
  } catch {
    return null;
  }
}

function provenanceOf(input: {
  principal: { kind: string; id: string };
  client: { name: string; version: string } | null;
  transport: 'http' | 'stdio';
  sourceKind: string;
  reason: string;
}): ProposalProvenance {
  return {
    principal: input.principal,
    client: input.client,
    transport: input.transport,
    createdAt: new Date().toISOString(),
    source: { kind: input.sourceKind as ProposalProvenance['source']['kind'] },
    reason: input.reason,
  };
}

export type ModelCreateInput = {
  archjsonDir: string;
  templatesDir?: string;
  fontsDir?: string;
  name: string;
  templateId?: string;
  /** Raw archjson text when no templateId is given. */
  archjsonRaw?: string;
  reason: string;
  sourceKind: string;
  principal: { kind: string; id: string };
  client: { name: string; version: string } | null;
  transport: 'http' | 'stdio';
  /** lw-chg-016 post-merge: idempotency key of the creating call + hash of its body. */
  idempotencyKey?: string;
  bodyHash?: string;
};

/**
 * Build and store a `model_create` proposal. The target model id follows the
 * lw-chg-010 rule (`<templateId>-<slug of name>`, `custom` when no template)
 * computed at proposal time; the name is checked for duplicates now and
 * again at accept. Throws WorkspaceError (TOO_LARGE, VALIDATION_FAILED,
 * NOT_FOUND, DUPLICATE_NAME).
 */
export async function createModelCreateProposal(input: ModelCreateInput): Promise<{ proposal: Proposal; modelId: string }> {
  const { archjsonDir } = input;
  const name = input.name.trim();
  if (!name) throw makeError('VALIDATION_FAILED', 'name must not be empty', { hint: 'Send a non-empty model name.' });
  if ((input.templateId === undefined) === (input.archjsonRaw === undefined)) {
    throw makeError('VALIDATION_FAILED', 'model_create needs exactly one of templateId or archjson', {
      hint: 'Pass templateId to instantiate a shipped template, or archjson with the whole document.',
    });
  }
  let document: ArchProject;
  if (input.templateId !== undefined) {
    if (!input.templatesDir) throw makeError('NOT_FOUND', `Template not found: ${input.templateId}`, { hint: 'This server has no templates directory; send archjson instead.' });
    const tpl = await readTemplateProject(input.templatesDir, input.templateId, 'en');
    if (!tpl) throw makeError('NOT_FOUND', `Template not found: ${input.templateId}`, { hint: 'List templates with GET /api/templates.' });
    document = { ...tpl, name };
  } else {
    checkDocumentSize(input.archjsonRaw!);
    document = { ...parseDocument(input.archjsonRaw!), name };
  }
  const dup = await findDuplicateName(archjsonDir, name);
  if (dup) throw duplicateName(dup);
  const templateId = input.templateId ?? 'custom';
  const modelId = await stableModelId(archjsonDir, templateId, name);
  const diffSummary = diffProjects(null, document);
  const previewPng = await renderPreview(document, input.fontsDir);
  const proposal = await createProposal(archjsonDir, {
    modelId,
    kind: 'model_create',
    operations: [],
    document,
    diffSummary,
    name,
    ...(input.templateId !== undefined ? { templateId: input.templateId } : {}),
    previewPng,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, bodyHash: input.bodyHash } : {}),
    provenance: provenanceOf(input),
    status: 'pending',
  });
  return { proposal, modelId };
}

export type ImportProposalInput = {
  archjsonDir: string;
  fontsDir?: string;
  modelId: string;
  baseRevision: string;
  archjsonRaw: string;
  reason: string;
  sourceKind: string;
  principal: { kind: string; id: string };
  client: { name: string; version: string } | null;
  transport: 'http' | 'stdio';
  /** lw-chg-016 post-merge: idempotency key of the creating call + hash of its body. */
  idempotencyKey?: string;
  bodyHash?: string;
};

/**
 * Build and store an `import` proposal for an existing model: one proposal
 * for the whole document, not limited by the operation cap, with one base
 * revision, a diff summary and a preview. Throws WorkspaceError.
 */
export async function createImportProposal(input: ImportProposalInput): Promise<Proposal> {
  const { archjsonDir, modelId } = input;
  const current = await readModel(archjsonDir, modelId);
  if (!current) {
    const { listModels } = await import('./models.js');
    const models = await listModels(archjsonDir);
    throw makeError('MODEL_NOT_FOUND', 'Model not found', {
      hint: 'List the available models with list_models, then retry with one of those ids.',
      details: { available: models.map((m) => ({ id: m.id, name: m.name })) },
    });
  }
  checkDocumentSize(input.archjsonRaw);
  const document = parseDocument(input.archjsonRaw);
  const diffSummary = diffProjects(current, document);
  const previewPng = await renderPreview(document, input.fontsDir);
  return createProposal(archjsonDir, {
    modelId,
    kind: 'import',
    operations: [],
    document,
    diffSummary,
    previewPng,
    baseRevision: input.baseRevision,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, bodyHash: input.bodyHash } : {}),
    provenance: provenanceOf(input),
    status: 'pending',
  });
}

export type { WorkspaceError };
