// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Accept/reject of a proposal (lw-chg-004-mcp-canvas-snapshot-act,
 * LW-FR-REV-005/006, AC-11..AC-14). Only a `human` principal with write
 * access decides; a stale proposal cannot be accepted; accepting applies
 * every operation through the normal save path and audits both principals.
 * lw-chg-009-proposal-partial-accept (LW-FR-REV-007, AC-1): `accept` with
 * `selectedOperations` applies only those operations, refuses a selection
 * that references a tempId of an unselected operation, and sets the status
 * to `partially-accepted` (or `accepted` when every operation is selected).
 */
import type { PolicyEngine, Principal } from '@linked-workspace/arch-access';
import { CATALOG_DOC } from './policy-resource.js';
import { loadArchProject, stringifyArchProject, type ArchProject } from '@linked-workspace/arch-core';
import { archProjectFromYDoc, ensureDocShape } from '@linked-workspace/arch-collab';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Doc as YDoc } from 'yjs';
import { type AuditLog } from './audit.js';
import { applyOperations, validateOperations } from './canvas-ops.js';
import { duplicateName } from './errors.js';
import { readModel } from './models.js';
import { scanForSecrets } from './secret-scan.js';
import { findDuplicateName } from './model-ids.js';
import { modelFilePath } from './paths.js';
import {
  isProposalStale,
  readProposal,
  revisionOfProject,
  updateProposal,
  type Proposal,
  type ProposalOperation,
} from './proposals.js';
import { publish } from './events.js';
import { applyModelWrite } from './write-path.js';

export type DecideDeps = {
  archjsonDir: string;
  policy: PolicyEngine;
  audit: AuditLog;
  getRoom?: (modelId: string) => YDoc | undefined;
};

export type DecideResult =
  | { ok: true; status: 'accepted' | 'partially-accepted' | 'rejected'; id?: string; project?: ArchProject; applied?: 'room' | 'file'; revision?: string }
  | { ok: false; status: number; code: string; message: string; hint?: string; details?: Record<string, unknown>; reasonCode?: string; rule?: string };

/** Fields of an operation that may point at the tempId of another operation. */
function referencedTempIds(op: ProposalOperation): string[] {
  const out: string[] = [];
  for (const v of [op.ref, op.source, op.target, op.anchor, op.container]) {
    if (typeof v === 'string') out.push(v);
  }
  if (Array.isArray(op.refs)) out.push(...op.refs.filter((r): r is string => typeof r === 'string'));
  return out;
}

/**
 * AC-1 (lw-chg-009): a selected operation may not reference the tempId of an
 * unselected operation. Returns an error message naming both indexes, or null.
 */
function dependentOnUnselected(operations: ProposalOperation[], selected: Set<number>): string | null {
  const creatorOfTempId = new Map<string, number>();
  operations.forEach((op, i) => {
    if (op.tempId) creatorOfTempId.set(op.tempId, i);
  });
  for (const i of selected) {
    for (const ref of referencedTempIds(operations[i]!)) {
      const creator = creatorOfTempId.get(ref);
      if (creator !== undefined && !selected.has(creator)) {
        return `operation ${i} refers to an element created by unselected operation ${creator}`;
      }
    }
  }
  return null;
}

async function readRawModel(archjsonDir: string, modelId: string): Promise<string | null> {
  const p = modelFilePath(archjsonDir, modelId);
  if (!p) return null;
  try {
    return await readFile(p, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Read the authoritative current model state: the live Yjs room when one is
 * open, otherwise the file on disk. Keeps accept/reject consistent with the
 * live canvas so stale checks and diffs use the same revision.
 */
async function readCurrentModel(deps: DecideDeps, modelId: string): Promise<ArchProject | null> {
  const ydoc = deps.getRoom?.(modelId);
  if (ydoc) {
    try {
      ensureDocShape(ydoc);
      return archProjectFromYDoc(ydoc);
    } catch {
      /* fall through to disk on transient invalid room state */
    }
  }
  return readModel(deps.archjsonDir, modelId);
}

export async function decideProposal(
  deps: DecideDeps,
  principal: Principal,
  modelId: string,
  proposalId: string,
  action: 'accept' | 'reject',
  selectedOperations?: number[],
): Promise<DecideResult> {
  // Access through the same PolicyEngine as canvas writes (LW-FR-ACC-009).
  // lw-chg-022 AC-2: decide() surfaces the reason code in the 403 and the audit
  // line; the current model and catalog go in as OPA data (AC-1).
  const model = await readCurrentModel(deps, modelId);
  const decision = await deps.policy.decide({
    action: 'write',
    principal,
    resource: {
      kind: 'proposal',
      modelId,
      proposalId,
      operation: action,
      model: model ?? undefined,
      catalog: CATALOG_DOC,
    },
    revision: model ? revisionOfProject(model) : undefined,
  });
  if (!decision.allowed) {
    await deps.audit.deny(principal, `proposal.${action}`, `proposal:${proposalId}`, 'api', {
      decisionId: decision.decisionId,
      reasonCode: decision.reasonCode,
      rule: decision.rule,
    });
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Forbidden',
      reasonCode: decision.reasonCode,
      rule: decision.rule,
    };
  }
  // Only a human decides (AC-12: an agent cannot accept its own proposal).
  if (principal.type !== 'human') {
    await deps.audit.deny(principal, `proposal.${action}`, `proposal:${proposalId}`, 'api');
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'Only a human principal can accept or reject a proposal' };
  }
  const proposal = await readProposal(deps.archjsonDir, modelId, proposalId);
  if (!proposal) return { ok: false, status: 404, code: 'PROPOSAL_NOT_FOUND', message: 'Proposal not found' };
  if (proposal.status !== 'pending') {
    return { ok: false, status: 409, code: 'CONFLICT', message: `Proposal is ${proposal.status}` };
  }

  if (action === 'reject') {
    await updateProposal(deps.archjsonDir, modelId, proposalId, {
      status: 'rejected',
      decidedBy: { kind: principal.type, id: principal.id },
      decidedAt: new Date().toISOString(),
    });
    await deps.audit.allow(principal, 'proposal.reject', `proposal:${proposalId}`, 'api');
    announceDecision(modelId, proposalId, 'rejected', principal);
    return { ok: true, status: 'rejected' };
  }

  // Accept: lw-chg-014 whole-document proposals go through the same write path.
  const kind = proposal.kind ?? 'operations';
  if (kind === 'model_create') {
    // AC-2: the target id is fixed at proposal time; it must still be free, and the name still unique.
    const existing = await readCurrentModel(deps, modelId);
    if (existing) {
      return { ok: false, status: 409, code: 'CONFLICT', message: `Model ${modelId} already exists`, hint: 'Choose another name and propose again.' };
    }
    const dup = await findDuplicateName(deps.archjsonDir, proposal.name ?? '');
    if (dup) {
      const we = duplicateName(dup);
      return { ok: false, status: 409, code: we.code, message: we.message, hint: we.hint, details: we.details };
    }
    const document = proposal.document;
    if (!document) return { ok: false, status: 409, code: 'CONFLICT', message: 'Proposal carries no document' };
    let project: ArchProject;
    try {
      project = { ...loadArchProject(stringifyArchProject(document)), name: proposal.name ?? document.name };
    } catch (e) {
      return { ok: false, status: 409, code: 'CONFLICT', message: `Proposal document no longer validates: ${e instanceof Error ? e.message : String(e)}` };
    }
    const written = await applyModelWrite(
      { archjsonDir: deps.archjsonDir, audit: deps.audit, getRoom: deps.getRoom },
      { modelId, project, principal, auditAction: 'apply_proposal', auditSource: 'api', skipAudit: true },
    );
    if (!written.ok) {
      return { ok: false, status: written.status, code: written.error.code, message: written.error.message, hint: written.error.hint, details: written.error.details };
    }
    await updateProposal(deps.archjsonDir, modelId, proposalId, {
      status: 'accepted',
      decidedBy: { kind: principal.type, id: principal.id },
      decidedAt: new Date().toISOString(),
    });
    const proposer: Principal = {
      type: proposal.provenance.principal.kind as Principal['type'],
      id: proposal.provenance.principal.id,
      role: 'agent',
      authenticated: false,
    };
    await deps.audit.recordProposalApply(proposer, principal, `proposal:${proposalId}`, 'api');
    return { ok: true, status: 'accepted', id: modelId, project: written.project, applied: written.applied, revision: written.revision };
  }
  if (kind === 'import') {
    // AC-7: a stale import cannot be accepted.
    const live = await readCurrentModel(deps, modelId);
    const current = live ? revisionOfProject(live) : null;
    if (isProposalStale(proposal, current)) {
      return {
        ok: false,
        status: 409,
        code: 'STALE_PROPOSAL',
        message: 'Proposal is stale: the model moved on; a new proposal is needed',
        hint: 'Take a new snapshot with canvas_snapshot and propose the import again from that revision.',
      };
    }
    const document = proposal.document;
    if (!document) return { ok: false, status: 409, code: 'CONFLICT', message: 'Proposal carries no document' };
    let project: ArchProject;
    try {
      if (scanForSecrets(document).length) {
        return { ok: false, status: 409, code: 'SECRET_DETECTED', message: 'Import contains a potential secret.' };
      }
      project = loadArchProject(stringifyArchProject(document));
    } catch (e) {
      return { ok: false, status: 409, code: 'CONFLICT', message: `Proposal document no longer validates: ${e instanceof Error ? e.message : String(e)}` };
    }
    const written = await applyModelWrite(
      { archjsonDir: deps.archjsonDir, audit: deps.audit, getRoom: deps.getRoom },
      { modelId, project, principal, auditAction: 'apply_proposal', auditSource: 'api', skipAudit: true },
    );
    if (!written.ok) {
      return { ok: false, status: written.status, code: written.error.code, message: written.error.message, hint: written.error.hint, details: written.error.details };
    }
    await updateProposal(deps.archjsonDir, modelId, proposalId, {
      status: 'accepted',
      decidedBy: { kind: principal.type, id: principal.id },
      decidedAt: new Date().toISOString(),
    });
    const proposer: Principal = {
      type: proposal.provenance.principal.kind as Principal['type'],
      id: proposal.provenance.principal.id,
      role: 'agent',
      authenticated: false,
    };
    await deps.audit.recordProposalApply(proposer, principal, `proposal:${proposalId}`, 'api');
    return { ok: true, status: 'accepted', id: modelId, project: written.project, applied: written.applied, revision: written.revision };
  }

  // lw-chg-034 AC-8: doc proposals write markdown to docs/ on human accept.
  if (kind === 'doc') {
    const docPath = proposal.docPath;
    const docContent = proposal.docContent;
    if (!docPath || !docContent) {
      return { ok: false, status: 409, code: 'CONFLICT', message: 'Doc proposal carries no path or content' };
    }
    // Path safety re-check (defense in depth; doc_propose already validated).
    const normalizedPath = docPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if ((!normalizedPath.startsWith('adr/') && !normalizedPath.startsWith('notes/')) || normalizedPath.includes('..')) {
      return { ok: false, status: 409, code: 'CONFLICT', message: `Invalid doc path: "${docPath}"` };
    }
    // Re-run secret-scan at accept time (defense in depth).
    const findings = scanForSecrets({ path: normalizedPath, content: docContent });
    if (findings.length > 0) {
      return {
        ok: false,
        status: 409,
        code: 'SECRET_DETECTED',
        message: `Secret-scan gate: ${findings.length} potential secret(s) detected in doc content.`,
        hint: 'Reject this proposal and ask the author to remove secret values.',
        details: { findings },
      };
    }
    // Resolve the docs/ directory relative to archjsonDir.
    const docsRoot = join(deps.archjsonDir, '..', '..', 'docs');
    const targetPath = join(docsRoot, normalizedPath);
    // Path safety: ensure the resolved path is under docsRoot.
    const resolvedTarget = resolve(targetPath);
    const resolvedRoot = resolve(docsRoot);
    if (!resolvedTarget.startsWith(resolvedRoot + '/') && resolvedTarget !== resolvedRoot) {
      return { ok: false, status: 409, code: 'CONFLICT', message: `Doc path escapes docs/: "${docPath}"` };
    }
    await mkdir(dirname(resolvedTarget), { recursive: true });
    await writeFile(resolvedTarget, docContent.endsWith('\n') ? docContent : `${docContent}\n`, 'utf8');
    await updateProposal(deps.archjsonDir, modelId, proposalId, {
      status: 'accepted',
      decidedBy: { kind: principal.type, id: principal.id },
      decidedAt: new Date().toISOString(),
    });
    const proposer: Principal = {
      type: proposal.provenance.principal.kind as Principal['type'],
      id: proposal.provenance.principal.id,
      role: 'agent',
      authenticated: false,
    };
    await deps.audit.recordProposalApply(proposer, principal, `proposal:${proposalId}`, 'api');
    return { ok: true, status: 'accepted', id: modelId };
  }

  // Accept: stale proposals cannot be accepted (AC-13).
  const project = await readCurrentModel(deps, modelId);
  const current = project ? revisionOfProject(project) : null;
  if (isProposalStale(proposal, current)) {
    return { ok: false, status: 409, code: 'STALE_PROPOSAL', message: 'Proposal is stale: the model moved on; a new proposal is needed', hint: 'Take a new snapshot with canvas_snapshot and propose again from that revision.' };
  }
  if (!project) return { ok: false, status: 404, code: 'MODEL_NOT_FOUND', message: 'Model not found' };

  // Partial accept (lw-chg-009, AC-1): the caller may name the operations to
  // apply. The selection must be a non-empty set of valid indexes, and a
  // selected operation may not reference a tempId of an unselected one.
  let operations = proposal.operations;
  let partial = false;
  if (selectedOperations !== undefined) {
    const valid =
      selectedOperations.length > 0 &&
      selectedOperations.every((i) => Number.isInteger(i) && i >= 0 && i < proposal.operations.length) &&
      new Set(selectedOperations).size === selectedOperations.length;
    if (!valid) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SELECTION',
        message: `operations must be a non-empty list of unique indexes between 0 and ${proposal.operations.length - 1}`,
      };
    }
    const selected = new Set(selectedOperations);
    const depError = dependentOnUnselected(proposal.operations, selected);
    if (depError) {
      return { ok: false, status: 409, code: 'CONFLICT', message: depError };
    }
    operations = selectedOperations.map((i) => proposal.operations[i]!);
    partial = selected.size < proposal.operations.length;
  }

  // Re-validate the operations against the current model before applying (AC-14).
  const outcome = validateOperations(project, proposal.viewId, operations);
  if (!outcome.ok) {
    return {
      ok: false,
      status: 409,
      code: 'CONFLICT',
      message: `Proposal no longer validates: ${outcome.errors.map((e) => e.message).join('; ')}`,
    };
  }
  const { preview } = await applyOperations(project, proposal.viewId, operations);
  const written = await applyModelWrite(
    { archjsonDir: deps.archjsonDir, audit: deps.audit, getRoom: deps.getRoom },
    {
      modelId,
      project: preview,
      principal,
      auditAction: 'apply_proposal',
      auditSource: 'api',
      skipAudit: true,
    },
  );
  if (!written.ok) {
    return {
      ok: false,
      status: written.status,
      code: written.error.code,
      message: written.error.message,
      details: written.error.details,
    };
  }
  const nextStatus = partial ? 'partially-accepted' : 'accepted';
  await updateProposal(deps.archjsonDir, modelId, proposalId, {
    status: nextStatus,
    decidedBy: { kind: principal.type, id: principal.id },
    decidedAt: new Date().toISOString(),
  });
  // LW-FR-AUD-002: both subjects, who proposed and who accepted.
  const proposer: Principal = {
    type: proposal.provenance.principal.kind as Principal['type'],
    id: proposal.provenance.principal.id,
    role: 'agent',
    authenticated: false,
  };
  await deps.audit.recordProposalApply(proposer, principal, `proposal:${proposalId}`, 'api');
  announceDecision(modelId, proposalId, 'accepted', principal);
  return {
    ok: true,
    status: nextStatus,
    project: written.project,
    applied: written.applied,
    revision: written.revision,
  };
}

/** lw-chg-016 AC-3: announce a decision on the agent event channel. */
function announceDecision(modelId: string, proposalId: string, status: string, principal: Principal): void {
  publish('proposal.decided', { proposalId, modelId, status, by: { kind: principal.type, id: principal.id } });
}

/** Raw model text (for byte-for-byte comparisons in AC-11). */
export async function rawModelText(archjsonDir: string, modelId: string): Promise<string | null> {
  return readRawModel(archjsonDir, modelId);
}

export type { Proposal };
