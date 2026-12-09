// SPDX-License-Identifier: AGPL-3.0-only
import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createPolicyEngine } from './policy.js';
import { LOCAL_PRINCIPAL, type PolicyInput } from './types.js';

const input: PolicyInput = { action: 'write', principal: LOCAL_PRINCIPAL, resource: { room: 'demo' } };

describe('policy engines', () => {
  it('allow-all permits everything and does not redact', async () => {
    const policy = createPolicyEngine({ mode: 'allow-all' });
    expect(policy.enabled).toBe(false);
    expect(await policy.allow(input)).toBe(true);
    const view = { nodes: [], edges: [] };
    expect(await policy.redact(view, input)).toBe(view);
  });

  describe('opa adapter', () => {
    let server: Server | null = null;
    afterEach(async () => {
      if (server) await new Promise<void>((r) => server!.close(() => r()));
      server = null;
    });

    async function startOpa(result: boolean): Promise<string> {
      server = createServer((req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ result }));
      });
      await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
      const addr = server!.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      return `http://127.0.0.1:${port}/v1/data/arch/allow`;
    }

    it('allows when OPA returns true and denies when false', async () => {
      const allowUrl = await startOpa(true);
      const allow = createPolicyEngine({ mode: 'opa', url: allowUrl, timeoutMs: 1000, failOpen: false, cacheTtlMs: 0 });
      expect(await allow.allow(input)).toBe(true);
      await new Promise<void>((r) => server!.close(() => r()));
      server = null;

      const denyUrl = await startOpa(false);
      const deny = createPolicyEngine({ mode: 'opa', url: denyUrl, timeoutMs: 1000, failOpen: false, cacheTtlMs: 0 });
      expect(await deny.allow(input)).toBe(false);
    });

    it('denies on a stopped decision point unless fail-open is set', async () => {
      const url = await startOpa(true);
      await new Promise<void>((r) => server!.close(() => r()));
      server = null;
      const closed = createPolicyEngine({ mode: 'opa', url, timeoutMs: 200, failOpen: false, cacheTtlMs: 0 });
      expect(await closed.allow(input)).toBe(false);
      const open = createPolicyEngine({ mode: 'opa', url, timeoutMs: 200, failOpen: true, cacheTtlMs: 0 });
      expect(await open.allow(input)).toBe(true);
    });

    async function startOpaPayload(payload: unknown): Promise<string> {
      server = createServer((req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      });
      await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
      const addr = server!.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      return `http://127.0.0.1:${port}/v1/data/arch/graph/decision`;
    }

    it('[lw-chg-020-opa-graph-policy-as-data/AC-2] decide() parses an object result with reason and decision_id', async () => {
      const url = await startOpaPayload({
        result: { allow: false, reason: 'subnet "sn-1" must be composed into a network', violations: [{ code: 'nesting', elementId: 'sn-1' }] },
        decision_id: 'dec-123',
      });
      const policy = createPolicyEngine({ mode: 'opa', url, timeoutMs: 1000, failOpen: false, cacheTtlMs: 0 });
      const decision = await policy.decide(input);
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toBe('subnet "sn-1" must be composed into a network');
      expect(decision.decisionId).toBe('dec-123');
      expect(await policy.allow(input)).toBe(false);
    });

    it('[lw-chg-020-opa-graph-policy-as-data/AC-3] decide() parses a boolean result and an object allow', async () => {
      const boolUrl = await startOpa(true);
      const bool = createPolicyEngine({ mode: 'opa', url: boolUrl, timeoutMs: 1000, failOpen: false, cacheTtlMs: 0 });
      expect(await bool.decide(input)).toEqual({ allowed: true });
      await new Promise<void>((r) => server!.close(() => r()));
      server = null;

      const objUrl = await startOpaPayload({ result: { allow: true, reason: 'ok' } });
      const obj = createPolicyEngine({ mode: 'opa', url: objUrl, timeoutMs: 1000, failOpen: false, cacheTtlMs: 0 });
      expect(await obj.decide(input)).toEqual({ allowed: true, reason: 'ok' });
    });

    it('[lw-chg-020-opa-graph-policy-as-data/AC-4] allow-all decide() is allowed with no external call', async () => {
      const policy = createPolicyEngine({ mode: 'allow-all' });
      expect(await policy.decide(input)).toEqual({ allowed: true });
    });
  });
});
