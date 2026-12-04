// SPDX-License-Identifier: AGPL-3.0-only
// B-06: agent settings endpoints are admin-only. The role gate is applied
// before (and independently of) the policy engine, so even an allow-all
// policy cannot let a viewer read or change agent settings.
import type { PolicyEngine, Principal } from '@linked-workspace/arch-access';

export const AGENT_SETTINGS_ACTION = 'settings.agent';

export async function authorizeAgentSettings(policy: PolicyEngine, principal: Principal): Promise<boolean> {
  if (principal.role !== 'admin') return false;
  return policy.allow({
    action: AGENT_SETTINGS_ACTION,
    principal,
    resource: { kind: 'settings', section: 'agent' },
  });
}
