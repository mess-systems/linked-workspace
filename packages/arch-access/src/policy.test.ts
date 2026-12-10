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

describe('lw-chg-022-opa-graph-policy-as-data adapter scenarios', () => {
  let server: { s: import('node:http').Server | null } = { s: null };
  afterEach(async () => {
    if (server.s) await new Promise<void>((r) => server.s!.close(() => r()));
    server.s = null;
  });

  async function startStub(handler: (body: unknown) => unknown): Promise<string> {
    const { createServer } = await import('node:http');
    server.s = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(handler(raw.length ? JSON.parse(raw) : {})));
      });
    });
    await new Promise<void>((r) => server.s!.listen(0, '127.0.0.1', r));
    const addr = server.s!.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    return `http://127.0.0.1:${port}/v1/data/arch/graph/decision`;
  }

  it('[lw-chg-022-opa-graph-policy-as-data/AC-3] OPA unreachable fails closed with reasonCode opa.unavailable', async () => {
    // Port 1 is not listening: connection refused.
    const engine = createPolicyEngine({ mode: 'opa', url: 'http://127.0.0.1:1/allow', decideUrl: 'http://127.0.0.1:1/decision', timeoutMs: 500, failOpen: false, cacheTtlMs: 0 });
    const d = await engine.decide(input);
    expect(d.allowed).toBe(false);
    expect(d.reasonCode).toBe('opa.unavailable');
  });

  it('[lw-chg-022-opa-graph-policy-as-data/AC-3] OPA_FAIL_OPEN allows with the audited policy.failOpen code', async () => {
    const engine = createPolicyEngine({ mode: 'opa', url: 'http://127.0.0.1:1/allow', decideUrl: 'http://127.0.0.1:1/decision', timeoutMs: 500, failOpen: true, cacheTtlMs: 0 });
    const d = await engine.decide(input);
    expect(d.allowed).toBe(true);
    expect(d.reasonCode).toBe('policy.failOpen');
  });

  it('[lw-chg-022-opa-graph-policy-as-data/AC-4] the TTL cache key includes the model revision', async () => {
    let calls = 0;
    const url = await startStub(() => {
      calls++;
      return { result: { allow: calls === 1 ? false : true, reasonCode: calls === 1 ? 'policy.graph.nesting' : undefined } };
    });
    const engine = createPolicyEngine({ mode: 'opa', url, decideUrl: url, timeoutMs: 1000, failOpen: false, cacheTtlMs: 60_000 });
    const base = { action: 'write', principal: LOCAL_PRINCIPAL, resource: { kind: 'model', modelId: 'm' } };
    const d1 = await engine.decide({ ...base, revision: 'rev-1' });
    expect(d1.allowed).toBe(false);
    expect(d1.reasonCode).toBe('policy.graph.nesting');
    // Same question, same revision -> served from cache, no new OPA call.
    const d1b = await engine.decide({ ...base, revision: 'rev-1' });
    expect(d1b.allowed).toBe(false);
    expect(calls).toBe(1);
    // Changed revision -> re-evaluated, never the stale answer.
    const d2 = await engine.decide({ ...base, revision: 'rev-2' });
    expect(d2.allowed).toBe(true);
    expect(calls).toBe(2);
  });

  it('[lw-chg-022-opa-graph-policy-as-data/AC-1] decide() sends the model/catalog data documents and parses rule + reasonCode', async () => {
    let seen: unknown;
    const url = await startStub((body) => {
      seen = (body as { input: { resource: unknown } }).input.resource;
      return { result: { allow: false, reason: 'x', reasonCode: 'policy.graph.cidrOverlap', rule: 'arch.graph.violations.cidr-overlap' }, decision_id: 'dec-1' };
    });
    const engine = createPolicyEngine({ mode: 'opa', url, decideUrl: url, timeoutMs: 1000, failOpen: false, cacheTtlMs: 0 });
    const model = { name: 'm', elements: [], relations: [], views: [] };
    const d = await engine.decide({
      action: 'write',
      principal: LOCAL_PRINCIPAL,
      resource: { kind: 'model', modelId: 'm', model, catalog: { types: {} } },
      revision: 'abc123',
    });
    expect(d.allowed).toBe(false);
    expect(d.reasonCode).toBe('policy.graph.cidrOverlap');
    expect(d.rule).toBe('arch.graph.violations.cidr-overlap');
    expect(d.decisionId).toBe('dec-1');
    const res = seen as { model: unknown; catalog: unknown };
    expect(res.model).toEqual(model);
    expect(res.catalog).toEqual({ types: {} });
  });
});
