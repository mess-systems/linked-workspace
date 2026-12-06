// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One error shape for HTTP and MCP (lw-chg-010-stable-ids-structured-errors,
 * LW-FR-AGT-019): {code, message, hint?, details?, doc?}, published as
 * schemas/errors/error.json.
 */

export type WorkspaceError = {
  code: string;
  message: string;
  hint?: string;
  details?: Record<string, unknown>;
  doc?: string;
};

export type ErrorCode =
  | 'MODEL_NOT_FOUND'
  | 'DUPLICATE_NAME'
  | 'VALIDATION_FAILED'
  | 'CONFLICT'
  | 'FORBIDDEN'
  | 'PROPOSAL_NOT_FOUND'
  | 'STALE_PROPOSAL'
  | 'PROPOSAL_LIMIT'
  | 'TOO_LARGE'
  | 'NOT_INITIALIZED'
  | 'INTERNAL';

export function makeError(
  code: ErrorCode | string,
  message: string,
  opts?: { hint?: string; details?: Record<string, unknown>; doc?: string },
): WorkspaceError {
  const err: WorkspaceError = { code, message };
  if (opts?.hint !== undefined) err.hint = opts.hint;
  if (opts?.details !== undefined) err.details = opts.details;
  if (opts?.doc !== undefined) err.doc = opts.doc;
  return err;
}

export function modelNotFound(available: { id: string; name: string }[]): WorkspaceError {
  return makeError('MODEL_NOT_FOUND', 'Model not found', {
    hint: 'List the available models with GET /api/models, then retry with one of those ids.',
    details: { available },
    doc: 'README.md#http-api',
  });
}

export function duplicateName(existing: { id: string; name: string }): WorkspaceError {
  return makeError('DUPLICATE_NAME', `A model named "${existing.name}" already exists`, {
    hint: 'Choose a different model name; names are compared case-insensitively after trimming.',
    details: { existing },
  });
}

/** HTTP error body: the WorkspaceError itself (schemas/errors/error.json). */
export function httpErrorBody(err: WorkspaceError): WorkspaceError {
  return err;
}
