// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Audit log (LW-FR-AUD-001, LW-FR-AUD-002).
 *
 * Append-only JSONL journal beside the workspace data. Each record captures
 * principal kind+id, action, object id, time, result (allow|deny) and source
 * (ui|api|mcp|agent). Model prompt text and secret values are never written.
 */
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Principal } from '@linked-workspace/arch-access';

export type AuditSource = 'ui' | 'api' | 'mcp' | 'agent' | 'opa';
export type AuditResult = 'allow' | 'deny';

export type AuditRecord = {
  time: string;
  principalType: string;
  principalId: string;
  action: string;
  object: string;
  result: AuditResult;
  source: AuditSource;
  /** For proposal application: the proposer (agent or human). */
  proposedBy?: string;
  /** lw-chg-023: OPA decision id, so app audit and OPA decision logs correlate by one grep. */
  decisionId?: string;
  /** lw-chg-022: machine-stable reason code / rule id of the policy decision. */
  reasonCode?: string;
  rule?: string;
};

export class AuditLog {
  private readonly filePath: string;

  constructor(dataDir: string) {
    this.filePath = join(dataDir, '.audit', 'audit.jsonl');
  }

  async record(entry: Omit<AuditRecord, 'time'>): Promise<void> {
    const record: AuditRecord = { ...entry, time: new Date().toISOString() };
    await mkdir(join(this.filePath, '..'), { recursive: true });
    await appendFile(this.filePath, JSON.stringify(record) + '\n', 'utf8');
  }

  async allow(
    principal: Principal,
    action: string,
    object: string,
    source: AuditSource,
  ): Promise<void> {
    await this.record({
      principalType: principal.type,
      principalId: principal.id,
      action,
      object,
      result: 'allow',
      source,
    });
  }

  async deny(
    principal: Principal,
    action: string,
    object: string,
    source: AuditSource,
    decision?: { decisionId?: string; reasonCode?: string; rule?: string },
  ): Promise<void> {
    await this.record({
      principalType: principal.type,
      principalId: principal.id,
      action,
      object,
      result: 'deny',
      source,
      ...(decision?.decisionId !== undefined ? { decisionId: decision.decisionId } : {}),
      ...(decision?.reasonCode !== undefined ? { reasonCode: decision.reasonCode } : {}),
      ...(decision?.rule !== undefined ? { rule: decision.rule } : {}),
    });
  }

  /** LW-FR-AUD-002: proposal application writes both subjects. */
  async recordProposalApply(
    proposer: Principal,
    applier: Principal,
    object: string,
    source: AuditSource,
  ): Promise<void> {
    await this.record({
      principalType: applier.type,
      principalId: applier.id,
      action: 'apply_proposal',
      object,
      result: 'allow',
      source,
      proposedBy: `${proposer.type}:${proposer.id}`,
    });
  }
}
