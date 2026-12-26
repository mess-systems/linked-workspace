// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Worker environment: bindings and variables of wrangler.jsonc plus the two
 * secrets (TURNSTILE_SECRET, SESSION_KEY), which are set as Worker secrets and
 * never appear in the repository.
 */
import { limitsFromVars } from '../core/limits.js';
import type { DemoConfig } from '../core/router.js';

export interface Env {
  ADMISSION: DurableObjectNamespace;
  SESSION: DurableObjectNamespace;
  START_BURST: RateLimit;
  /** Secret: Turnstile siteverify secret. Never committed. */
  TURNSTILE_SECRET?: string;
  /** Secret: HMAC key for session cookies and MCP tokens. Never committed. */
  SESSION_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  DEMO_HOST?: string;
  MCP_BASE_URL?: string;
  SOURCE_REF?: string;
  DEMO_PAUSED?: string;
  CONTAINER_INSTANCE?: string;
  MAX_SESSIONS?: string;
  IDLE_MINUTES?: string;
  SESSION_MAX_MINUTES?: string;
  START_BURST_PER_MINUTE?: string;
  STARTS_PER_ADDRESS_PER_DAY?: string;
  MONTHLY_CONTAINER_MINUTES?: string;
}

export function configFromEnv(env: Env): DemoConfig {
  return {
    limits: limitsFromVars(env as unknown as Record<string, string | undefined>),
    demoPaused: env.DEMO_PAUSED === '1',
    turnstileSecret: env.TURNSTILE_SECRET ?? '',
    sessionKey: env.SESSION_KEY ?? '',
    turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? '',
    demoHost: env.DEMO_HOST ?? 'demo.gov.ext.svc.mess.systems',
    mcpBaseUrl: env.MCP_BASE_URL ?? `https://${env.DEMO_HOST ?? 'demo.gov.ext.svc.mess.systems'}`,
    sourceRef: env.SOURCE_REF ?? 'dev',
  };
}
