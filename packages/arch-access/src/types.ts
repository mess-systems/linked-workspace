// SPDX-License-Identifier: AGPL-3.0-only
export type PrincipalType = 'human' | 'agent' | 'anonymous';

export type Principal = {
  type: PrincipalType;
  id: string;
  role: string;
  authenticated: boolean;
};

export type PolicyInput = {
  action: string;
  resource: Record<string, unknown>;
  principal: Principal;
};

export const ANONYMOUS_PRINCIPAL: Principal = {
  type: 'anonymous',
  id: 'anonymous',
  role: 'viewer',
  authenticated: false,
};

/** Local development principal: full access, no external authentication. */
export const LOCAL_PRINCIPAL: Principal = {
  type: 'human',
  id: 'local',
  role: 'admin',
  authenticated: false,
};
