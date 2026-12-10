// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderView } from '@linked-workspace/arch-core';
import type { PolicyInput } from './types.js';

/**
 * Rich decision of a policy engine (lw-chg-020). `reason` is a human-readable
 * explanation of a denial, `decisionId` the id OPA attaches when decision logs
 * are enabled.
 */
export type PolicyDecision = {
  allowed: boolean;
  reason?: string;
  /** Machine-stable denial code for localized UI (lw-chg-025 AC-7, lw-chg-022 AC-2). */
  reasonCode?: string;
  /** Stable rule id of the deciding rule (lw-chg-022 D2). */
  rule?: string;
  decisionId?: string;
};

export interface PolicyEngine {
  readonly mode: string;
  readonly enabled: boolean;
  allow(input: PolicyInput): Promise<boolean>;
  decide(input: PolicyInput): Promise<PolicyDecision>;
  redact(view: RenderView, baseInput: PolicyInput): Promise<RenderView>;
}

export type PolicyConfig =
  | { mode: 'allow-all' }
  | { mode: 'opa'; url: string; decideUrl?: string; timeoutMs: number; failOpen: boolean; cacheTtlMs: number };

/** Default local mode: every action allowed, no redaction, no external calls. */
class AllowAllPolicy implements PolicyEngine {
  readonly mode = 'allow-all';
  readonly enabled = false;
  async allow(): Promise<boolean> {
    return true;
  }
  async decide(): Promise<PolicyDecision> {
    return { allowed: true };
  }
  async redact(view: RenderView): Promise<RenderView> {
    return view;
  }
}

async function withTimeout<T>(p: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('OPA request timeout')), timeoutMs);
  });
  try {
    return await Promise.race([p, t]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

/**
 * Parse an OPA decision result: either a boolean (single-rule endpoints such as
 * `/v1/data/arch/diagram/allow`) or an object `{ allow, reason, violations }`
 * (lw-chg-020 `data.arch.graph.decision`).
 */
function parseResult(result: unknown): PolicyDecision {
  if (typeof result === 'boolean') return { allowed: result };
  if (result !== null && typeof result === 'object') {
    const obj = result as { allow?: unknown; reason?: unknown; reasonCode?: unknown; reason_code?: unknown; rule?: unknown; rule_id?: unknown; decisionId?: unknown; decision_id?: unknown; id?: unknown };
    const decision: PolicyDecision = { allowed: obj.allow === true };
    // lw-chg-023 AC-1: when the endpoint returns a decision id, app-side audit
    // records correlate with the OPA decision-log upload by one grep.
    const decisionId = typeof obj.decisionId === 'string' && obj.decisionId.length > 0 ? obj.decisionId : typeof obj.decision_id === 'string' && obj.decision_id.length > 0 ? obj.decision_id : typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : undefined;
    if (decisionId !== undefined) decision.decisionId = decisionId;
    if (typeof obj.reason === 'string' && obj.reason.length > 0) decision.reason = obj.reason;
    const code = typeof obj.reasonCode === 'string' && obj.reasonCode.length > 0 ? obj.reasonCode : typeof obj.reason_code === 'string' && obj.reason_code.length > 0 ? obj.reason_code : undefined;
    if (code !== undefined) decision.reasonCode = code;
    const rule = typeof obj.rule === 'string' && obj.rule.length > 0 ? obj.rule : typeof obj.rule_id === 'string' && obj.rule_id.length > 0 ? obj.rule_id : undefined;
    if (rule !== undefined) decision.rule = rule;
    return decision;
  }
  return { allowed: false };
}

/** lw-chg-022 AC-3: OPA unreachable/non-decision answer. Fail-closed by default
 *  with reason code `opa.unavailable`; with failOpen the action is allowed but
 *  carries `policy.failOpen` so the fallback is audited. */
function unavailableDecision(failOpen: boolean): PolicyDecision {
  return failOpen
    ? { allowed: true, reasonCode: 'policy.failOpen', reason: 'policy service unavailable; fail-open fallback allowed this action' }
    : { allowed: false, reasonCode: 'opa.unavailable', reason: 'policy service unavailable' };
}

/** Open Policy Agent adapter. Network error or timeout denies unless failOpen is set. */
class OpaPolicy implements PolicyEngine {
  readonly mode = 'opa';
  readonly enabled = true;
  private cache = new Map<string, { decision: PolicyDecision; expiresAt: number }>();

  constructor(private readonly cfg: { url: string; decideUrl?: string; timeoutMs: number; failOpen: boolean; cacheTtlMs: number }) {}

  /** Boolean allow (read/redaction path) always uses the allow endpoint. */
  async allow(input: PolicyInput): Promise<boolean> {
    const decision = await this.evaluate(this.cfg.url, input);
    return decision.allowed;
  }

  async decide(input: PolicyInput): Promise<PolicyDecision> {
    // Rich decisions (graph rules over the model) go to decideUrl when
    // configured; boolean allow endpoints keep using url (lw-chg-022 D1).
    return this.evaluateWithCache(input, this.cfg.decideUrl ?? this.cfg.url);
  }

  private async evaluateWithCache(input: PolicyInput, endpoint: string): Promise<PolicyDecision> {
    // lw-chg-022 AC-4: the model revision is part of the cache key, so a
    // changed model is never answered from the stale TTL cache.
    const cacheKey = JSON.stringify([
      input.action,
      input.principal.type,
      input.principal.role,
      input.principal.authenticated,
      input.resource,
      input.revision ?? null,
    ]);
    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now) return cached.decision;
    const decision = await this.evaluate(endpoint, input);
    this.cache.set(cacheKey, { decision, expiresAt: now + this.cfg.cacheTtlMs });
    return decision;
  }

  private async evaluate(endpoint: string, input: PolicyInput): Promise<PolicyDecision> {
    try {
      const res = await withTimeout(
        fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ input }),
        }),
        this.cfg.timeoutMs,
      );
      if (!res.ok) return unavailableDecision(this.cfg.failOpen);
      const payload = (await res.json()) as { result?: unknown; decision_id?: unknown };
      const decision = parseResult(payload.result);
      if (typeof payload.decision_id === 'string') decision.decisionId = payload.decision_id;
      return decision;
    } catch {
      // lw-chg-022 AC-3: fail-closed with a localized reason code; the
      // fail-open fallback is allowed but carries its own code so the
      // fallback is auditable at the call site.
      return unavailableDecision(this.cfg.failOpen);
    }
  }

  async redact(view: RenderView, baseInput: PolicyInput): Promise<RenderView> {
    const nodes = await Promise.all(
      view.nodes.map(async (node) => {
        const { properties: _omit, ...rest } = node;
        const canTitle = await this.allow({ ...baseInput, action: 'read', resource: { field: 'title', nodeId: node.id } });
        const canSubtitle = await this.allow({ ...baseInput, action: 'read', resource: { field: 'subtitle', nodeId: node.id } });
        const entries = await Promise.all(
          Object.entries(node.properties ?? {}).map(async ([k, v]) => {
            const ok = await this.allow({ ...baseInput, action: 'read', resource: { field: `properties.${k}`, nodeId: node.id } });
            return ok ? ([k, v] as const) : null;
          }),
        );
        const props = Object.fromEntries(entries.filter((e): e is readonly [string, string] => e !== null));
        return {
          ...rest,
          title: canTitle ? node.title : '<redacted>',
          subtitle: canSubtitle ? node.subtitle : '',
          ...(Object.keys(props).length > 0 ? { properties: props } : {}),
        };
      }),
    );
    const edges = await Promise.all(
      view.edges.map(async (edge) => {
        const { properties: _omit, ...rest } = edge;
        const entries = await Promise.all(
          Object.entries(edge.properties ?? {}).map(async ([k, v]) => {
            const ok = await this.allow({ ...baseInput, action: 'read', resource: { field: `properties.${k}`, edgeId: edge.id } });
            return ok ? ([k, v] as const) : null;
          }),
        );
        const props = Object.fromEntries(entries.filter((e): e is readonly [string, string] => e !== null));
        return { ...rest, ...(Object.keys(props).length > 0 ? { properties: props } : {}) };
      }),
    );
    return { ...view, nodes, edges };
  }
}

export function createPolicyEngine(config: PolicyConfig): PolicyEngine {
  switch (config.mode) {
    case 'allow-all':
      return new AllowAllPolicy();
    case 'opa':
      return new OpaPolicy(config);
  }
}
