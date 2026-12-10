// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-023-opa-decision-logs-to-audit: POST /api/opa-decisions receives OPA
 * decision-log batches (decision_logs plugin upload) and appends one audit
 * record per decision, correlated by decision_id with the app-side denial
 * records (AC-1). Only decision metadata is stored: the input body (model,
 * resource, any secret values) is stripped before append (AC-2). Auth is a
 * bearer shared secret compared in constant time; a missing or wrong secret
 * answers 403, appends no decision, and the denial itself is audited without
 * the secret value (AC-3).
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { AuditLog, AuditRecord } from './audit.js';

export const OPA_DECISIONS_PATH = '/api/opa-decisions';

/** One OPA decision-log event as uploaded by the decision_logs plugin. */
type DecisionEvent = {
  decision_id?: unknown;
  path?: unknown;
  input?: { action?: unknown; principal?: unknown };
  result?: unknown;
};

/** Constant-time bearer compare on sha256 digests (length-independent). */
export function decisionSecretMatches(presented: string | undefined, expected: string): boolean {
  const a = createHash('sha256').update(presented ?? '', 'utf8').digest();
  const b = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(a, b);
}

/** Extract the bearer token from an authorization header value. */
export function bearerToken(authorization: string | undefined): string | undefined {
  const m = /^Bearer\s+(.+)$/i.exec(authorization ?? '');
  return m ? m[1]!.trim() : undefined;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/**
 * Map one uploaded event to an audit record. Never copies `input.resource`,
 * the raw input, or any other body field: only decision_id, principal
 * kind/id, action, path, result and reason/rule codes survive (AC-2).
 */
export function decisionToAuditRecord(event: DecisionEvent): Omit<AuditRecord, 'time'> | null {
  const decisionId = str(event.decision_id);
  if (!decisionId) return null;
  const principal = (event.input?.principal ?? null) as { type?: unknown; id?: unknown } | null;
  const resultObj = event.result !== null && typeof event.result === 'object' ? (event.result as Record<string, unknown>) : null;
  const allowed = resultObj ? resultObj.allow === true : event.result === true;
  const record: Omit<AuditRecord, 'time'> = {
    principalType: str(principal?.type) ?? 'unknown',
    principalId: str(principal?.id) ?? 'unknown',
    action: str(event.input?.action) ?? str(event.path) ?? 'opa:decision',
    object: str(event.path) ?? 'opa:decision',
    result: allowed ? 'allow' : 'deny',
    source: 'opa',
    decisionId,
  };
  const reasonCode = resultObj ? str(resultObj.reasonCode) ?? str(resultObj.reason_code) : undefined;
  const rule = resultObj ? str(resultObj.rule) ?? str(resultObj.rule_id) : undefined;
  if (reasonCode !== undefined) record.reasonCode = reasonCode;
  if (rule !== undefined) record.rule = rule;
  return record;
}

export type UploadOutcome = { status: number; body: unknown; appended: number };

/**
 * Handle one decision-log upload. Fail-closed on auth (AC-3): without a
 * configured secret or on a mismatch the upload is refused with 403 and no
 * decision is appended; the denial is audited without the presented secret.
 */
export async function handleOpaDecisionsUpload(args: {
  secret: string | undefined;
  audit: AuditLog;
  authorization: string | undefined;
  body: unknown;
}): Promise<UploadOutcome> {
  const auditDeniedAuth = async (reasonCode: string): Promise<void> => {
    await args.audit.record({
      principalType: 'system',
      principalId: 'opa-decision-logs',
      action: 'opa:decisions-upload',
      object: OPA_DECISIONS_PATH,
      result: 'deny',
      source: 'opa',
      reasonCode,
    });
  };

  if (!args.secret) {
    await auditDeniedAuth('policy.opaDecision.unconfigured');
    return { status: 403, body: { code: 'FORBIDDEN', message: 'Decision-log upload not configured' }, appended: 0 };
  }
  const presented = bearerToken(args.authorization);
  if (!presented || !decisionSecretMatches(presented, args.secret)) {
    // The presented token is never written to the audit log (AC-3).
    await auditDeniedAuth('policy.opaDecision.badSecret');
    return { status: 403, body: { code: 'FORBIDDEN', message: 'Forbidden' }, appended: 0 };
  }

  const events: DecisionEvent[] = Array.isArray(args.body) ? args.body : [args.body as DecisionEvent];
  let appended = 0;
  for (const event of events) {
    if (event === null || typeof event !== 'object') continue;
    const record = decisionToAuditRecord(event);
    if (!record) continue;
    await args.audit.record(record);
    appended += 1;
  }
  return { status: 200, body: { appended }, appended };
}
