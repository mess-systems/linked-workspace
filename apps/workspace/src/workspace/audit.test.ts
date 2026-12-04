// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-AUD-001/002: audit log is append-only, records allow and deny,
// and never rewrites a previously written line.
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuditLog } from './audit.js';
import type { Principal } from '@linked-workspace/arch-access';

const human: Principal = { type: 'human', id: 'alice', role: 'admin', authenticated: true };
const agent: Principal = { type: 'agent', id: 'bot-1', role: 'writer', authenticated: true };

describe('LW-FR-AUD-001/002 audit log', () => {
  it('records allow and deny with principal type, id, action, object, result, source', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'audit-'));
    const log = new AuditLog(dir);
    await log.allow(human, 'write', 'model:demo', 'ui');
    await log.deny(agent, 'write', 'model:demo', 'api');

    const raw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
    const lines = raw.trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      principalType: 'human',
      principalId: 'alice',
      action: 'write',
      object: 'model:demo',
      result: 'allow',
      source: 'ui',
    });
    expect(lines[1]).toMatchObject({
      principalType: 'agent',
      principalId: 'bot-1',
      result: 'deny',
      source: 'api',
    });
  });

  it('is append-only: re-reading after a second event returns the first line unchanged', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'audit-'));
    const log = new AuditLog(dir);
    await log.allow(human, 'save', 'model:m', 'ui');
    const firstRaw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
    const firstLine = firstRaw.trim().split('\n')[0];

    await log.deny(agent, 'join', 'room:r', 'mcp');
    const secondRaw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
    const secondFirstLine = secondRaw.trim().split('\n')[0];
    expect(secondFirstLine).toBe(firstLine);
  });

  it('recordProposalApply writes both proposer and applier (LW-FR-AUD-002)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'audit-'));
    const log = new AuditLog(dir);
    await log.recordProposalApply(agent, human, 'model:demo', 'ui');
    const raw = await readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
    const rec = JSON.parse(raw.trim().split('\n')[0]!);
    expect(rec.action).toBe('apply_proposal');
    expect(rec.principalId).toBe('alice');
    expect(rec.proposedBy).toBe('agent:bot-1');
  });
});
