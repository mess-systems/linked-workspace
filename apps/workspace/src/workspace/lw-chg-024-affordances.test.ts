// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-024-opa-client-affordances: the per-action affordance snapshot is
 * computed server-side through the policy seam (AC-1), the SSE channel
 * announces affordance changes (AC-2), and no write-action list remains in
 * the client source (AC-1). Every test title carries
 * [lw-chg-024-opa-client-affordances/AC-n].
 */
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { PolicyEngine, PolicyInput } from '@linked-workspace/arch-access';
import { computeAffordances, WRITE_ACTION_KEYS } from './affordances.js';
import { publish, resetEvents, bufferedEvents, subscribe } from './events.js';

const CHANGE = 'lw-chg-024-opa-client-affordances';

const PRINCIPAL = { type: 'human' as const, id: 'user-1', role: 'editor', authenticated: true };

function stubPolicy(deny: Record<string, string>): { policy: PolicyEngine; seen: PolicyInput[] } {
  const seen: PolicyInput[] = [];
  const policy: PolicyEngine = {
    mode: 'stub',
    enabled: true,
    allow: async () => true,
    decide: async (input) => {
      seen.push(input);
      const action = (input.resource as { action?: string }).action ?? '';
      const reasonCode = deny[action];
      return reasonCode ? { allowed: false, reasonCode } : { allowed: true };
    },
    redact: async (view) => view,
  };
  return { policy, seen };
}

describe(`${CHANGE} affordance snapshot`, () => {
  it(`[${CHANGE}/AC-1] the snapshot covers the server catalog and carries per-action reason codes from the policy seam`, async () => {
    const { policy, seen } = stubPolicy({ 'btn-save': 'policy.write.baseAgentOnly', 'ctx:delete': 'policy.graph.relationNotAllowed' });
    const snapshot = await computeAffordances(policy, PRINCIPAL, 'override');
    expect(Object.keys(snapshot).sort()).toEqual([...WRITE_ACTION_KEYS].sort());
    expect(snapshot['btn-save']).toEqual({ allowed: false, reasonCode: 'policy.write.baseAgentOnly' });
    expect(snapshot['ctx:delete']).toEqual({ allowed: false, reasonCode: 'policy.graph.relationNotAllowed' });
    expect(snapshot['btn-add-node']).toEqual({ allowed: true });
    // Every action was decided through the seam with its key in the resource.
    expect(seen.length).toBe(WRITE_ACTION_KEYS.length);
    expect(seen.every((i) => i.action === 'write' && (i.resource as { operation?: string }).operation === 'session')).toBe(true);
    expect(new Set(seen.map((i) => (i.resource as { action: string }).action)).size).toBe(WRITE_ACTION_KEYS.length);
  });

  it(`[${CHANGE}/AC-1] no hardcoded WRITE_ACTION_IDS list remains in the client source`, async () => {
    const client = await readFile(fileURLToPath(new URL('../client/collab-app.ts', import.meta.url)), 'utf8');
    expect(client).not.toContain('WRITE_ACTION_IDS');
  });

  it(`[${CHANGE}/AC-2] the event channel carries affordances.changed to subscribers and the replay buffer`, () => {
    resetEvents();
    const received: string[] = [];
    const unsub = subscribe((e) => received.push(e.type));
    publish('affordances.changed', { id: 'm1', revision: 'sha256:abc' });
    unsub();
    expect(received).toEqual(['affordances.changed']);
    expect(bufferedEvents().map((e) => e.type)).toContain('affordances.changed');
    resetEvents();
  });
});
