// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-AUD-001: if the audit log cannot be written, the caller must treat the
// write as failed (main.ts returns 500). This test proves AuditLog.record
// rejects when the target directory is not writable, and that the error
// propagates (no fire-and-forget swallow).
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuditLog } from './audit.js';
import type { Principal } from '@linked-workspace/arch-access';

const human: Principal = { type: 'human', id: 'alice', role: 'admin', authenticated: true };

describe('audit failure propagation', () => {
  it('record() rejects when the audit file path is a directory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'audit-dir-'));
    // Create a DIRECTORY where the audit file should be → appendFile fails.
    await mkdir(join(dir, '.audit', 'audit.jsonl'), { recursive: true });
    const log = new AuditLog(dir);
    await expect(log.allow(human, 'save', 'model:m', 'ui')).rejects.toThrow();
  });
});
