// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Guard-rail defaults of the public demo (spec AC-5 to AC-10). Cloudflare has no
 * hard spending cap for Containers compute, so the ceiling lives here and in the
 * Admission object. If the spec and design.md disagree with these numbers, the
 * spec wins.
 */
export interface DemoLimits {
  /** Running sessions at once; beyond that 503 + Retry-After (AC-5). */
  MAX_SESSIONS: number;
  /** Minutes without activity end a session (AC-6). */
  IDLE_MINUTES: number;
  /** Hard maximum of one session in minutes (AC-7). */
  SESSION_MAX_MINUTES: number;
  /** Per-address burst limit per minute (AC-8). */
  START_BURST_PER_MINUTE: number;
  /** Strict per-address starts per UTC day, counted in the Admission object (AC-8). */
  STARTS_PER_ADDRESS_PER_DAY: number;
  /** Monthly budget of container minutes, UTC calendar month (AC-9). */
  MONTHLY_CONTAINER_MINUTES: number;
}

export const DEFAULT_LIMITS: DemoLimits = {
  MAX_SESSIONS: 3,
  IDLE_MINUTES: 3,
  SESSION_MAX_MINUTES: 20,
  START_BURST_PER_MINUTE: 3,
  STARTS_PER_ADDRESS_PER_DAY: 10,
  // basic instance type: 100 container-hours stay under the 5 USD ceiling (design.md).
  MONTHLY_CONTAINER_MINUTES: 6000,
};

/** Parse the limits from Worker variables, falling back to the defaults. */
export function limitsFromVars(vars: Record<string, string | undefined>): DemoLimits {
  const num = (name: string, fallback: number): number => {
    const v = vars[name];
    if (v === undefined || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  return {
    MAX_SESSIONS: Math.floor(num('MAX_SESSIONS', DEFAULT_LIMITS.MAX_SESSIONS)),
    IDLE_MINUTES: num('IDLE_MINUTES', DEFAULT_LIMITS.IDLE_MINUTES),
    SESSION_MAX_MINUTES: num('SESSION_MAX_MINUTES', DEFAULT_LIMITS.SESSION_MAX_MINUTES),
    START_BURST_PER_MINUTE: Math.floor(num('START_BURST_PER_MINUTE', DEFAULT_LIMITS.START_BURST_PER_MINUTE)),
    STARTS_PER_ADDRESS_PER_DAY: Math.floor(num('STARTS_PER_ADDRESS_PER_DAY', DEFAULT_LIMITS.STARTS_PER_ADDRESS_PER_DAY)),
    MONTHLY_CONTAINER_MINUTES: Math.floor(num('MONTHLY_CONTAINER_MINUTES', DEFAULT_LIMITS.MONTHLY_CONTAINER_MINUTES)),
  };
}
