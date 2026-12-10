// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One write path (lw-chg-012-one-write-path, LW-FR-AGT-015 / LW-FR-EDT-010):
 * validate already happened at the caller; apply to the live room when open,
 * persist through writeModel (history), audit, return applied + revision.
 */
import type { Principal } from '@linked-workspace/arch-access';
import {
  archProjectFromYDoc,
  ensureDocShape,
  replaceProjectInYDoc,
} from '@linked-workspace/arch-collab';
import type { ArchProject } from '@linked-workspace/arch-core';
import type { Doc as YDoc } from 'yjs';
import type { AuditLog, AuditSource } from './audit.js';
import { makeError, type WorkspaceError } from './errors.js';
import { publish } from './events.js';
import { readModel, writeModel } from './models.js';
import { revisionOfProject } from './proposals.js';

export type WritePathDeps = {
  archjsonDir: string;
  audit: AuditLog;
  /** Live Yjs room for a model id, if one is open in this process. */
  getRoom?: (modelId: string) => YDoc | undefined;
};

export type WritePathOk = {
  ok: true;
  applied: 'room' | 'file';
  revision: string;
  project: ArchProject;
};

export type WritePathErr = {
  ok: false;
  status: number;
  error: WorkspaceError;
};

export type WritePathResult = WritePathOk | WritePathErr;

export type ApplyModelWriteOpts = {
  modelId: string;
  project: ArchProject;
  principal: Principal;
  /** When set, must equal the current revision or the write is refused. */
  ifMatch?: string | null;
  auditAction: string;
  auditSource: AuditSource;
  /** Skip the allow audit (caller records a richer entry, e.g. proposal apply). */
  skipAudit?: boolean;
};

/** Current revision of the live room when open, otherwise of the file on disk. */
export async function currentModelRevision(
  deps: WritePathDeps,
  modelId: string,
): Promise<string | null> {
  const ydoc = deps.getRoom?.(modelId);
  if (ydoc) {
    ensureDocShape(ydoc);
    return revisionOfProject(archProjectFromYDoc(ydoc));
  }
  const onDisk = await readModel(deps.archjsonDir, modelId);
  if (!onDisk) return null;
  return revisionOfProject(onDisk);
}

/**
 * Apply a validated project through the one write path.
 * Room first: replace the open Y.Doc when present, then persist and audit.
 */
export async function applyModelWrite(
  deps: WritePathDeps,
  opts: ApplyModelWriteOpts,
): Promise<WritePathResult> {
  const { modelId, project, principal, ifMatch, auditAction, auditSource, skipAudit } = opts;

  if (ifMatch !== undefined && ifMatch !== null && ifMatch !== '') {
    const current = await currentModelRevision(deps, modelId);
    if (current !== null && ifMatch !== current) {
      return {
        ok: false,
        status: 409,
        error: makeError('CONFLICT', 'If-Match does not match the current revision', {
          hint: 'Reload the model, take the current revision, and retry the write.',
          details: { revision: current },
        }),
      };
    }
  }

  const ydoc = deps.getRoom?.(modelId);
  if (ydoc) {
    try {
      ensureDocShape(ydoc);
      replaceProjectInYDoc(ydoc, project);
    } catch (e) {
      const current = revisionOfProject(archProjectFromYDoc(ydoc));
      return {
        ok: false,
        status: 409,
        error: makeError('CONFLICT', e instanceof Error ? e.message : 'Could not update the open room', {
          hint: 'Close the tab or retry after the room is idle.',
          details: { revision: current },
        }),
      };
    }
    await writeModel(deps.archjsonDir, modelId, project, principal.id);
    if (!skipAudit) {
      await deps.audit.allow(principal, auditAction, `model:${modelId}`, auditSource);
    }
    // lw-chg-016 AC-5: every successful write announces the new revision.
    publish('models.changed', { id: modelId, revision: revisionOfProject(project), source: auditSource });
    // lw-chg-024 AC-2: a new revision can change per-action policy outcomes.
    publish('affordances.changed', { id: modelId, revision: revisionOfProject(project) });
    return {
      ok: true,
      applied: 'room',
      revision: revisionOfProject(project),
      project,
    };
  }

  await writeModel(deps.archjsonDir, modelId, project, principal.id);
  if (!skipAudit) {
    await deps.audit.allow(principal, auditAction, `model:${modelId}`, auditSource);
  }
  publish('models.changed', { id: modelId, revision: revisionOfProject(project), source: auditSource });
    // lw-chg-024 AC-2: a new revision can change per-action policy outcomes.
    publish('affordances.changed', { id: modelId, revision: revisionOfProject(project) });
  return {
    ok: true,
    applied: 'file',
    revision: revisionOfProject(project),
    project,
  };
}
