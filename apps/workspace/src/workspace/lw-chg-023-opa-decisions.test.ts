// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-023-opa-decision-logs-to-audit: POST /api/opa-decisions appends OPA
 * decision-log batches to the audit log correlated by decision_id (AC-1),
 * stores metadata only - never input bodies or secret values (AC-2) - and is
 * fail-closed on auth, auditing the denial without the secret (AC-3). The
 * last test round-trips a real gzip upload over HTTP. Every test title
 * carries [lw-chg-023-opa-decision-logs-to-audit/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import type { Principal } from '@linked-workspace/arch-access';
import { AuditLog } from './audit.js';
import { bearerToken, decisionSecretMatches, handleOpaDecisionsUpload } from './opa-decisions.js';

const CHANGE = 'lw-chg-023-opa-decision-logs-to-audit';
const SECRET = 'test-decision-secret';

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'lw-023-'));
  const audit = new AuditLog(dir);
  return { dir, audit };
}

async function auditText(dir: string): Promise<string> {
  return readFile(join(dir, '.audit', 'audit.jsonl'), 'utf8');
}

async function auditLines(dir: string): Promise<Record<string, unknown>[]> {
  const raw = await auditText(dir);
  return raw.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

const DENY_EVENT = {
  decision_id: 'dec-0001',
  path: 'arch/graph/decision',
  input: {
    action: 'write',
    principal: { type: 'human', id: 'user-1', role: 'editor' },
    resource: { kind: 'model', modelId: 'm1' },
  },
  result: { allow: false, reason: 'nesting required', reasonCode: 'policy.graph.nesting', rule: 'graph/deny_nesting' },
};

describe(`${CHANGE} decision-log upload`, () => {
  it(`[${CHANGE}/AC-1] a secret-authenticated batch appends correlated audit records; app-side denial carries the same decision_id`, async () => {
    const { dir, audit } = await setup();
    try {
      const out = await handleOpaDecisionsUpload({
        secret: SECRET,
        audit,
        authorization: `Bearer ${SECRET}`,
        body: [DENY_EVENT],
      });
      expect(out.status).toBe(200);
      expect(out.appended).toBe(1);
      const lines = await auditLines(dir);
      const rec = lines.find((l) => l.decisionId === 'dec-0001');
      expect(rec).toBeDefined();
      expect(rec).toMatchObject({
        principalType: 'human',
        principalId: 'user-1',
        action: 'write',
        result: 'deny',
        source: 'opa',
        reasonCode: 'policy.graph.nesting',
        rule: 'graph/deny_nesting',
      });
      // App-side denial of the same request carries the same decision_id.
      const principal: Principal = { type: 'human', id: 'user-1', role: 'editor', authenticated: true };
      await audit.deny(principal, 'write', 'model:m1', 'api', { decisionId: 'dec-0001', reasonCode: 'policy.graph.nesting', rule: 'graph/deny_nesting' });
      const raw = await auditText(dir);
      expect(raw.split('\n').filter((l) => l.includes('dec-0001')).length).toBe(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-2] the stored log contains neither the model body nor secret values from the input`, async () => {
    const { dir, audit } = await setup();
    try {
      const event = {
        ...DENY_EVENT,
        decision_id: 'dec-0002',
        input: {
          ...DENY_EVENT.input,
          resource: {
            kind: 'model',
            modelId: 'm1',
            model: { name: 'PLANTED-MODEL-BODY-XYZ', elements: [{ id: 'e1', name: 'PLANTED-ELEMENT-XYZ' }] },
            apiKey: 'PLANTED-SECRET-ABC',
          },
        },
      };
      const out = await handleOpaDecisionsUpload({ secret: SECRET, audit, authorization: `Bearer ${SECRET}`, body: [event] });
      expect(out.status).toBe(200);
      // A wrong-secret attempt must not leak the presented token either.
      const denied = await handleOpaDecisionsUpload({ secret: SECRET, audit, authorization: 'Bearer PLANTED-BEARER-XYZ', body: [event] });
      expect(denied.status).toBe(403);
      const raw = await auditText(dir);
      expect(raw).not.toContain('PLANTED-MODEL-BODY-XYZ');
      expect(raw).not.toContain('PLANTED-ELEMENT-XYZ');
      expect(raw).not.toContain('PLANTED-SECRET-ABC');
      expect(raw).not.toContain('PLANTED-BEARER-XYZ');
      expect(raw).not.toContain(SECRET);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-3] missing secret or wrong token: 403, nothing appended, denial audited without the secret`, async () => {
    const { dir, audit } = await setup();
    try {
      // No secret configured at all: fail closed.
      const unconfigured = await handleOpaDecisionsUpload({ secret: undefined, audit, authorization: `Bearer ${SECRET}`, body: [DENY_EVENT] });
      expect(unconfigured.status).toBe(403);
      expect(unconfigured.appended).toBe(0);
      // Wrong token.
      const wrong = await handleOpaDecisionsUpload({ secret: SECRET, audit, authorization: 'Bearer wrong-token-value', body: [DENY_EVENT] });
      expect(wrong.status).toBe(403);
      expect(wrong.appended).toBe(0);
      // Missing header.
      const missing = await handleOpaDecisionsUpload({ secret: SECRET, audit, authorization: undefined, body: [DENY_EVENT] });
      expect(missing.status).toBe(403);
      const lines = await auditLines(dir);
      // No decision records were appended; only the two audited denials.
      expect(lines.filter((l) => l.decisionId !== undefined).length).toBe(0);
      const denials = lines.filter((l) => l.action === 'opa:decisions-upload' && l.result === 'deny');
      expect(denials.length).toBe(3);
      expect(denials.map((d) => d.reasonCode).sort()).toEqual([
        'policy.opaDecision.badSecret',
        'policy.opaDecision.badSecret',
        'policy.opaDecision.unconfigured',
      ]);
      const raw = await auditText(dir);
      expect(raw).not.toContain('wrong-token-value');
      expect(raw).not.toContain(SECRET);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-1] real HTTP round-trip: gzip chunk with bearer secret is appended; wrong secret is 403`, async () => {
    const { dir, audit } = await setup();
    let server: Server | undefined;
    try {
      server = createServer(async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const raw = Buffer.concat(chunks);
        const { gunzipSync } = await import('node:zlib');
        const bodyRaw = (req.headers['content-encoding'] ?? '') === 'gzip' ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
        const outcome = await handleOpaDecisionsUpload({
          secret: SECRET,
          audit,
          authorization: req.headers.authorization,
          body: bodyRaw ? JSON.parse(bodyRaw) : null,
        });
        res.writeHead(outcome.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(outcome.body));
      });
      await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
      const port = (server.address() as AddressInfo).port;
      const batch = JSON.stringify([{ ...DENY_EVENT, decision_id: 'dec-http-1' }]);
      const okRes = await fetch(`http://127.0.0.1:${port}/api/opa-decisions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-encoding': 'gzip', authorization: `Bearer ${SECRET}` },
        body: gzipSync(Buffer.from(batch)),
      });
      expect(okRes.status).toBe(200);
      expect(((await okRes.json()) as { appended: number }).appended).toBe(1);
      const badRes = await fetch(`http://127.0.0.1:${port}/api/opa-decisions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer nope' },
        body: batch,
      });
      expect(badRes.status).toBe(403);
      const lines = await auditLines(dir);
      expect(lines.some((l) => l.decisionId === 'dec-http-1')).toBe(true);
    } finally {
      await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-4] the audit file with decision_id records lives inside DATA_DIR and docs name the secret`, async () => {
    const { dir, audit } = await setup();
    try {
      // The audit journal is rooted at the workspace root (DATA_DIR), so a
      // DATA_DIR backup covers decision_id records.
      const principal: Principal = { type: 'human', id: 'user-1', role: 'editor', authenticated: true };
      await audit.deny(principal, 'write', 'model:m1', 'api', { decisionId: 'dec-backup-1', reasonCode: 'policy.graph.nesting' });
      const raw = await auditText(dir);
      expect(raw).toContain('dec-backup-1');
      // docs/deployment.md names OPA_DECISION_SECRET and the DATA_DIR backup coverage.
      const { readFile: rf } = await import('node:fs/promises');
      const { fileURLToPath } = await import('node:url');
      const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
      const docs = await rf(join(repoRoot, 'docs/deployment.md'), 'utf8');
      expect(docs).toContain('OPA_DECISION_SECRET');
      expect(docs).toContain('DATA_DIR');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('bearer token extraction and constant-time compare', () => {
    expect(bearerToken('Bearer abc')).toBe('abc');
    expect(bearerToken('bearer  abc ')).toBe('abc');
    expect(bearerToken('Basic abc')).toBeUndefined();
    expect(bearerToken(undefined)).toBeUndefined();
    expect(decisionSecretMatches('abc', 'abc')).toBe(true);
    expect(decisionSecretMatches('abc', 'abd')).toBe(false);
    expect(decisionSecretMatches(undefined, 'abc')).toBe(false);
    expect(decisionSecretMatches('', '')).toBe(true);
  });
});
