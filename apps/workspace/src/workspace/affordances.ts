// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-024-opa-client-affordances: the server-side catalog of write actions
 * and the per-action affordance snapshot computed through the policy seam.
 * Keys are stable element handles: toolbar DOM ids (`btn-save`, ...) and
 * `ctx:<data-action>` for context-menu entries. The client resolves keys by
 * convention, so no write-action list lives in the client source (AC-1).
 */
import type { PolicyEngine, Principal } from '@linked-workspace/arch-access';

export type ActionAffordance = { allowed: boolean; reasonCode?: string };
export type AffordanceSnapshot = Record<string, ActionAffordance>;

/** Write-action keys; the client maps each key to its element (AC-1). */
export const WRITE_ACTION_KEYS = [
  'btn-save',
  'btn-add-node',
  'btn-clear',
  'btn-import',
  'btn-agent',
  'btn-view-new',
  'btn-view-rename',
  'btn-view-delete',
  'btn-connect',
  'btn-time-layer-new',
  'btn-undo',
  'btn-redo',
  'project-badge',
  'ctx:edit',
  'ctx:duplicate',
  'ctx:fit-frame',
  'ctx:remove-group',
  'ctx:collapse-frame',
  'ctx:expand-frame',
  'ctx:delete',
] as const;

/**
 * Decide every write action for the principal through the policy seam and
 * return the snapshot carried in the session payload. The model revision,
 * when given, feeds the adapter cache key (lw-chg-022 AC-4).
 */
export async function computeAffordances(
  policy: PolicyEngine,
  principal: Principal,
  layerKind: string,
  revision?: string,
): Promise<AffordanceSnapshot> {
  const snapshot: AffordanceSnapshot = {};
  for (const key of WRITE_ACTION_KEYS) {
    const decision = await policy.decide({
      action: 'write',
      principal,
      resource: { layerKind, operation: 'session', action: key },
      ...(revision !== undefined ? { revision } : {}),
    });
    snapshot[key] = {
      allowed: decision.allowed,
      ...(decision.reasonCode !== undefined ? { reasonCode: decision.reasonCode } : {}),
    };
  }
  return snapshot;
}
