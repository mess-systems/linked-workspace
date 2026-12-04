// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderView } from '@linked-workspace/arch-core';
import type { PolicyInput } from './types.js';

export interface PolicyEngine {
  readonly mode: string;
  readonly enabled: boolean;
  allow(input: PolicyInput): Promise<boolean>;
  redact(view: RenderView, baseInput: PolicyInput): Promise<RenderView>;
}

export type PolicyConfig =
  | { mode: 'allow-all' }
  | { mode: 'opa'; url: string; timeoutMs: number; failOpen: boolean; cacheTtlMs: number };

/** Default local mode: every action allowed, no redaction, no external calls. */
class AllowAllPolicy implements PolicyEngine {
  readonly mode = 'allow-all';
  readonly enabled = false;
  async allow(): Promise<boolean> {
    return true;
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

/** Open Policy Agent adapter. Network error or timeout denies unless failOpen is set. */
class OpaPolicy implements PolicyEngine {
  readonly mode = 'opa';
  readonly enabled = true;
  private cache = new Map<string, { allowed: boolean; expiresAt: number }>();

  constructor(private readonly cfg: { url: string; timeoutMs: number; failOpen: boolean; cacheTtlMs: number }) {}

  async allow(input: PolicyInput): Promise<boolean> {
    const cacheKey = JSON.stringify([
      input.action,
      input.principal.type,
      input.principal.role,
      input.principal.authenticated,
      input.resource,
    ]);
    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now) return cached.allowed;

    const decide = async (): Promise<boolean> => {
      const res = await withTimeout(
        fetch(this.cfg.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ input }),
        }),
        this.cfg.timeoutMs,
      );
      if (!res.ok) return this.cfg.failOpen;
      const payload = (await res.json()) as { result?: unknown };
      return payload.result === true;
    };

    let allowed: boolean;
    try {
      allowed = await decide();
    } catch {
      allowed = this.cfg.failOpen;
    }
    this.cache.set(cacheKey, { allowed, expiresAt: now + this.cfg.cacheTtlMs });
    return allowed;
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
