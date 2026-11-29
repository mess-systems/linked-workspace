// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramSpec } from '../schema/diagram-spec.js';
import type { PolicyInput } from './types.js';

/**
 * When `OPA_ALLOW_URL` is unset or empty, policy checks are skipped and every
 * action is allowed (anonymous read/write). Set the URL to enable OPA.
 */
function opaAllowUrl(): string {
  return (process.env.OPA_ALLOW_URL ?? '').trim();
}

const OPA_TIMEOUT_MS = Number(process.env.OPA_TIMEOUT_MS ?? 1000);
const OPA_FAIL_OPEN = process.env.OPA_FAIL_OPEN === '1';
const OPA_CACHE_TTL_MS = Number(process.env.OPA_CACHE_TTL_MS ?? 1500);

const allowCache = new Map<string, { allowed: boolean; expiresAt: number }>();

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

export function isOpaPolicyEnabled(): boolean {
  return opaAllowUrl().length > 0;
}

export async function policyAllow(input: PolicyInput): Promise<boolean> {
  const OPA_URL = opaAllowUrl();
  if (!OPA_URL) return true;

  const cacheKey = JSON.stringify([
    input.action,
    input.principal.type,
    input.principal.role,
    input.principal.authenticated,
    input.resource,
  ]);
  const now = Date.now();
  const cached = allowCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.allowed;
  }

  const request = fetch(OPA_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input }),
  });

  try {
    const res = await withTimeout(request, OPA_TIMEOUT_MS);
    if (!res.ok) {
      const allowed = OPA_FAIL_OPEN;
      allowCache.set(cacheKey, { allowed, expiresAt: now + OPA_CACHE_TTL_MS });
      return allowed;
    }
    const payload = (await res.json()) as { result?: unknown };
    const allowed = payload.result === true;
    allowCache.set(cacheKey, { allowed, expiresAt: now + OPA_CACHE_TTL_MS });
    return allowed;
  } catch {
    const allowed = OPA_FAIL_OPEN;
    allowCache.set(cacheKey, { allowed, expiresAt: now + OPA_CACHE_TTL_MS });
    return allowed;
  }
}

export async function redactSpecByPolicy(spec: DiagramSpec, baseInput: PolicyInput): Promise<DiagramSpec> {
  const redactedNodes = await Promise.all(
    spec.nodes.map(async (node) => {
      const { properties: _omittedProperties, ...nodeWithoutProperties } = node;
      const canReadTitle = await policyAllow({
        ...baseInput,
        action: 'read',
        resource: { field: 'title', nodeId: node.id },
      });
      const canReadSubtitle = await policyAllow({
        ...baseInput,
        action: 'read',
        resource: { field: 'subtitle', nodeId: node.id },
      });
      const properties = node.properties ?? {};
      const filteredEntries = await Promise.all(
        Object.entries(properties).map(async ([k, v]) => {
          const allowed = await policyAllow({
            ...baseInput,
            action: 'read',
            resource: { field: `properties.${k}`, nodeId: node.id },
          });
          return allowed ? ([k, v] as const) : null;
        }),
      );
      const nextProps = Object.fromEntries(
        filteredEntries.filter((entry): entry is readonly [string, string] => entry !== null),
      );
      return {
        ...nodeWithoutProperties,
        title: canReadTitle ? node.title : '<redacted>',
        subtitle: canReadSubtitle ? node.subtitle : '',
        ...(Object.keys(nextProps).length > 0 ? { properties: nextProps } : {}),
      };
    }),
  );

  const redactedEdges = await Promise.all(
    spec.edges.map(async (edge) => {
      const { properties: _omittedProperties, ...edgeWithoutProperties } = edge;
      const properties = edge.properties ?? {};
      const filteredEntries = await Promise.all(
        Object.entries(properties).map(async ([k, v]) => {
          const allowed = await policyAllow({
            ...baseInput,
            action: 'read',
            resource: { field: `properties.${k}`, edgeId: edge.id },
          });
          return allowed ? ([k, v] as const) : null;
        }),
      );
      const nextProps = Object.fromEntries(
        filteredEntries.filter((entry): entry is readonly [string, string] => entry !== null),
      );
      return {
        ...edgeWithoutProperties,
        ...(Object.keys(nextProps).length > 0 ? { properties: nextProps } : {}),
      };
    }),
  );

  return {
    ...spec,
    nodes: redactedNodes,
    edges: redactedEdges,
  };
}
