// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Proposal store (lw-chg-004-mcp-canvas-snapshot-act, LW-FR-REV-005).
 *
 * Proposals are files under `<archjsonDir>/.proposals/<modelId>/<id>.json`,
 * next to the model, written atomically (temp file + rename) and visible in
 * git. They are never read as models. Statuses: pending | accepted |
 * partially-accepted | rejected | stale. A proposal is stale when its
 * baseRevision differs from the current model revision.
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadArchProject, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { modelFilePath } from './paths.js';
import type { EvidenceItem as CanonicalEvidenceItem, ExternalRef } from '@linked-workspace/arch-core';

export type ProposalSourceKind = 'agent' | 'collector' | 'import' | 'human';

/**
 * lw-chg-034 Pillar 1 (AC-2): EvidenceItem unified with the canonical L0
 * evidence[] schema. The old `kind`/`ref` fields are preserved as deprecated
 * aliases mapping to `source`/`artifact` for backward compatibility with
 * existing proposal files.
 */
export type EvidenceItem = {
  /** Canonical fields (W3C PROV-O-aligned). */
  source: string;
  artifact: string;
  observedAt: string;
  generatedBy?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  note?: string;
  confidence?: number;
  /** @deprecated Use `source` instead. Maps kind -> source. */
  kind?: string;
  /** @deprecated Use `artifact` instead. Maps ref -> artifact. */
  ref?: string;
};

/** Convert a legacy EvidenceItem (kind/ref) to the canonical shape. */
export function normalizeEvidenceItem(item: EvidenceItem): CanonicalEvidenceItem {
  return {
    source: item.source ?? item.kind ?? '',
    artifact: item.artifact ?? item.ref ?? '',
    observedAt: item.observedAt ?? new Date().toISOString(),
    ...(item.generatedBy ? { generatedBy: item.generatedBy } : {}),
    ...(item.verifiedBy ? { verifiedBy: item.verifiedBy } : {}),
    ...(item.verifiedAt ? { verifiedAt: item.verifiedAt } : {}),
    ...(item.note ? { note: item.note } : {}),
    ...(item.confidence !== undefined ? { confidence: item.confidence } : {}),
  };
}

export type { ExternalRef };

export type PlaceStrategy = 'below' | 'right' | 'inside' | 'row' | 'grid';

export type ProposalOperation = {
  op: 'add_element' | 'add_relation' | 'update_element' | 'remove' | 'place' | 'auto_layout' | 'update_view' | 'upsert_composite' | 'remove_composite';
  tempId?: string;
  type?: string;
  name?: string;
  description?: string;
  source?: string;
  target?: string;
  ref?: string;
  set?: Record<string, unknown>;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  strategy?: PlaceStrategy;
  anchor?: string;
  gap?: number;
  refs?: string[];
  container?: string;
  confidence?: number;
  evidence?: EvidenceItem[];
  // lw-chg-033 P4/E4: new view/composite operation fields.
  viewId?: string;
  edgeRouting?: 'orthogonal' | 'straight';
  id?: string;
  label?: string;
  width?: number;
  height?: number;
};

export type ProposalProvenance = {
  principal: { kind: string; id: string };
  client: { name: string; version: string } | null;
  transport: 'http' | 'stdio';
  createdAt: string;
  source: { kind: ProposalSourceKind };
  reason: string;
};

export type ProposalStatus = 'pending' | 'accepted' | 'partially-accepted' | 'rejected' | 'stale';

/**
 * lw-chg-014: a proposal is either a list of canvas operations (lw-chg-004,
 * the default when `kind` is absent) or a whole-document proposal
 * (`model_create` targets a not-yet-existing model id, `import` replaces an
 * existing one). Document kinds carry `document`, `diffSummary` and a
 * rendered `previewPng`; `model_create` also carries `name`/`templateId` and
 * has no base revision (there is no base model).
 */
export type ProposalKind = 'operations' | 'model_create' | 'import' | 'doc';

import type { DiffCounts, DiffSummary } from '@linked-workspace/arch-core';
export type { DiffCounts, DiffSummary };

export type Proposal = {
  id: string;
  modelId: string;
  baseRevision?: string;
  viewId?: string;
  kind?: ProposalKind;
  operations: ProposalOperation[];
  /** Full .archjson document for `model_create` / `import` proposals. */
  document?: ArchProject;
  /**
   * Resolved preview project for `operations` proposals, stored at creation
   * time so preview/render never re-applies operations (which would duplicate
   * elements when the base model already contains them, e.g. after accept).
   */
  resolvedProject?: ArchProject;
  /** Counts of added/changed/removed elements, relations and views by id. */
  diffSummary?: DiffSummary;
  /** model_create: the requested model name. */
  name?: string;
  /** model_create: the shipped template the document was built from, if any. */
  templateId?: string;
  /** model_create/import: base64 PNG of the default view, rendered at creation. */
  previewPng?: string | null;
  /** lw-chg-034 AC-8: doc proposal - target path relative to docs/ (e.g. "adr/ADR-001-x.md"). */
  docPath?: string;
  /** lw-chg-034 AC-8: doc proposal - markdown content to write on accept. */
  docContent?: string;
  provenance: ProposalProvenance;
  status: ProposalStatus;
  /** lw-chg-016: idempotency key of the creating call + hash of its body. */
  idempotencyKey?: string;
  bodyHash?: string;
  /** Results of validating each operation at creation time. */
  results?: { ok: boolean; id?: string; error?: string }[];
  decidedBy?: { kind: string; id: string };
  decidedAt?: string;
};

export const DEFAULT_OPEN_PROPOSAL_LIMIT = 20;

export function openProposalLimit(): number {
  const raw = Number(process.env.OPEN_PROPOSAL_LIMIT ?? DEFAULT_OPEN_PROPOSAL_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_OPEN_PROPOSAL_LIMIT;
}

function proposalsDir(archjsonDir: string, modelId: string): string | null {
  if (!modelFilePath(archjsonDir, modelId)) return null;
  return join(archjsonDir, '.proposals', modelId);
}

/** SHA-256 of the canonical document (the same canonicalization as a save). */
export function revisionOfProject(project: ArchProject): string {
  return `sha256:${createHash('sha256').update(stringifyArchProject(project), 'utf8').digest('hex')}`;
}

/** Current revision of a stored model, or null when the model does not exist. */
export async function modelRevision(archjsonDir: string, modelId: string): Promise<string | null> {
  const project = await readModelSafe(archjsonDir, modelId);
  return project ? revisionOfProject(project) : null;
}

async function readModelSafe(archjsonDir: string, modelId: string): Promise<ArchProject | null> {
  const p = modelFilePath(archjsonDir, modelId);
  if (!p) return null;
  try {
    return loadArchProject(await readFile(p, 'utf8'));
  } catch {
    return null;
  }
}

export async function listProposals(archjsonDir: string, modelId: string): Promise<Proposal[]> {
  const dir = proposalsDir(archjsonDir, modelId);
  if (!dir) return [];
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return [];
  }
  const out: Proposal[] = [];
  for (const name of entries.sort()) {
    if (!name.endsWith('.json')) continue;
    try {
      out.push(JSON.parse(await readFile(join(dir, name), 'utf8')) as Proposal);
    } catch {
      /* skip unreadable files */
    }
  }
  return out;
}

export async function readProposal(archjsonDir: string, modelId: string, proposalId: string): Promise<Proposal | null> {
  const dir = proposalsDir(archjsonDir, modelId);
  if (!dir || !/^[A-Za-z0-9._-]+$/.test(proposalId)) return null;
  try {
    return JSON.parse(await readFile(join(dir, `${proposalId}.json`), 'utf8')) as Proposal;
  } catch {
    return null;
  }
}

/** Count pending proposals by principal (LW-FR-AGT-014 open proposal limit). */
export async function countOpenProposals(
  archjsonDir: string,
  modelId: string,
  principal: { kind: string; id: string },
): Promise<number> {
  const all = await listProposals(archjsonDir, modelId);
  return all.filter(
    (p) => p.status === 'pending' && p.provenance.principal.kind === principal.kind && p.provenance.principal.id === principal.id,
  ).length;
}

function newProposalId(): string {
  return `prop-${Date.now().toString(36)}-${createHash('sha256').update(`${Date.now()}:${Math.random()}`).digest('hex').slice(0, 10)}`;
}

/** Atomic write: temp file in the same directory, then rename. */
async function writeProposalFile(dir: string, name: string, proposal: Proposal): Promise<void> {
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.${name}.tmp`);
  await writeFile(tmp, JSON.stringify(proposal, null, 2) + '\n', 'utf8');
  await rename(tmp, join(dir, name));
}

export async function createProposal(archjsonDir: string, proposal: Omit<Proposal, 'id'> & { id?: string }): Promise<Proposal> {
  const dir = proposalsDir(archjsonDir, proposal.modelId);
  if (!dir) throw new Error(`Invalid model id: ${proposal.modelId}`);
  const full: Proposal = { ...proposal, id: proposal.id ?? newProposalId() };
  await writeProposalFile(dir, `${full.id}.json`, full);
  return full;
}

/** Update status/decided fields of an existing proposal (atomic rewrite). */
export async function updateProposal(
  archjsonDir: string,
  modelId: string,
  proposalId: string,
  patch: Partial<Pick<Proposal, 'status' | 'decidedBy' | 'decidedAt'>>,
): Promise<Proposal | null> {
  const existing = await readProposal(archjsonDir, modelId, proposalId);
  if (!existing) return null;
  const next: Proposal = { ...existing, ...patch };
  const dir = proposalsDir(archjsonDir, modelId);
  if (!dir) return null;
  await writeProposalFile(dir, `${proposalId}.json`, next);
  return next;
}

/** A proposal is stale when its base revision differs from the model's current revision.
 *  lw-chg-033 P3/D5: decided proposals (status !== 'pending') are never stale. */
export function isProposalStale(proposal: Proposal, currentRevision: string | null): boolean {
  if (proposal.status !== 'pending') return false;
  if (proposal.baseRevision === undefined) return false;
  return currentRevision !== null && proposal.baseRevision !== currentRevision;
}

/**
 * lw-chg-014 (review finding Q-05): a `model_create` proposal is stale when its
 * target model id is already taken (for example by another accepted proposal).
 * One helper shared by the REST list (main.ts) and the MCP views (mcp.ts), so
 * both surfaces report the same stale flag. Operation and import proposals
 * carry a base revision and stay on isProposalStale.
 */
export async function isModelCreateProposalStale(archjsonDir: string, proposal: Proposal): Promise<boolean> {
  if (proposal.status !== 'pending') return false;
  if ((proposal.kind ?? 'operations') !== 'model_create') return false;
  return (await modelRevision(archjsonDir, proposal.modelId)) !== null;
}

/**
 * lw-chg-014: pending `model_create` proposals live under `.proposals/<targetModelId>/`
 * even though the target model does not exist yet, so they are listed by
 * scanning all proposal directories, not one model's.
 */
export async function listModelCreateProposals(archjsonDir: string): Promise<Proposal[]> {
  const root = join(archjsonDir, '.proposals');
  let subdirs: string[];
  try {
    subdirs = (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  const out: Proposal[] = [];
  for (const sub of subdirs.sort()) {
    // Every `.proposals` subdir is named by a model id: proposalsDir creates a
    // directory only for ids that pass modelFilePath. No extra guard here;
    // the kind filter below is what keeps non-model_create content out.
    for (const p of await listProposals(archjsonDir, sub)) {
      if ((p.kind ?? 'operations') === 'model_create') out.push(p);
    }
  }
  return out;
}

/** Test helper: remove the proposals directory of a model. */
export async function removeProposalsDir(archjsonDir: string, modelId: string): Promise<void> {
  const dir = proposalsDir(archjsonDir, modelId);
  if (dir) await rm(dir, { recursive: true, force: true });
}
