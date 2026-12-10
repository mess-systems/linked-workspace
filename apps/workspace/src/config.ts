// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Single environment schema for the workspace server entry point (12-factor).
 * Library packages receive plain options; only this composition root reads env.
 * An unknown or empty required value stops the process before it accepts
 * connections. The message names the variable and never prints a secret value.
 */
import { z } from 'zod';
import type { AuthConfig, PolicyConfig } from '@linked-workspace/arch-access';

const envSchema = z.object({
  // 0 means bind an ephemeral port (OS-assigned); the listen callback updates it.
  PORT: z.coerce.number().int().nonnegative().default(8080),
  PERSISTENCE_DIR: z.string().min(1).optional(),
  LINKED_WORKSPACE_REPO_ROOT: z.string().min(1).optional(),
  WORKSPACE_AUTOSAVE_MS: z.coerce.number().int().nonnegative().default(2500),
  COLLAB_AGENT_CORS_ORIGIN: z.string().default(''),

  AUTH_MODE: z.enum(['no-auth', 'proxy-headers', 'oidc']).default('no-auth'),
  OIDC_ISSUER: z.string().min(1).optional(),
  OIDC_AUDIENCE: z.string().min(1).optional(),
  OIDC_JWKS_URL: z.string().min(1).optional(),

  POLICY_MODE: z.enum(['allow-all', 'opa']).default('allow-all'),
  OPA_ALLOW_URL: z.string().min(1).optional(),
  OPA_DECIDE_URL: z.string().min(1).optional(),
  OPA_TIMEOUT_MS: z.coerce.number().int().positive().default(1000),
  OPA_FAIL_OPEN: z.enum(['0', '1']).default('0'),
  OPA_CACHE_TTL_MS: z.coerce.number().int().nonnegative().default(1500),
  // lw-chg-023: bearer secret for POST /api/opa-decisions (OPA decision-log uploads).
  OPA_DECISION_SECRET: z.string().min(1).optional(),

  AGENT_MODEL: z.string().min(1).optional(),
  AGENT_BASE_URL: z.string().min(1).optional(),
  AGENT_API_KEY: z.string().min(1).optional(),
  AGENT_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().optional(),
  AGENT_USER_ID: z.string().min(1).optional(),
  AGENT_HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
  AGENT_HTTP_MAX_BODY: z.coerce.number().int().positive().default(1_500_000),

  DEMO_MODE: z.enum(['0', '1']).default('0'),
  SOURCE_REF: z.string().min(1).optional(),
  DEMO_MCP_URL: z.string().min(1).optional(),
});

/** A full or abbreviated commit id, or a release tag such as v0.2.0. */
const SOURCE_REF_PATTERN = /^(v?\d+\.\d+\.\d+|[0-9a-f]{7,40})$/i;

export type ServerConfig = z.infer<typeof envSchema> & {
  auth: AuthConfig;
  policy: PolicyConfig;
};

function fail(message: string): never {
  throw new Error(`configuration error: ${message}`);
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    fail(detail);
  }
  const c = parsed.data;

  let auth: AuthConfig;
  if (c.AUTH_MODE === 'oidc') {
    if (!c.OIDC_ISSUER || !c.OIDC_AUDIENCE || !c.OIDC_JWKS_URL) {
      fail('AUTH_MODE=oidc requires OIDC_ISSUER, OIDC_AUDIENCE and OIDC_JWKS_URL');
    }
    auth = { mode: 'oidc', issuer: c.OIDC_ISSUER, audience: c.OIDC_AUDIENCE, jwksUrl: c.OIDC_JWKS_URL };
  } else if (c.AUTH_MODE === 'proxy-headers') {
    auth = { mode: 'proxy-headers' };
  } else {
    auth = { mode: 'no-auth' };
  }

  let policy: PolicyConfig;
  if (c.POLICY_MODE === 'opa') {
    if (!c.OPA_ALLOW_URL) fail('POLICY_MODE=opa requires OPA_ALLOW_URL');
    policy = {
      mode: 'opa',
      url: c.OPA_ALLOW_URL,
      decideUrl: c.OPA_DECIDE_URL,
      timeoutMs: c.OPA_TIMEOUT_MS,
      failOpen: c.OPA_FAIL_OPEN === '1',
      cacheTtlMs: c.OPA_CACHE_TTL_MS,
    };
  } else {
    policy = { mode: 'allow-all' };
  }

  // lw-chg-019: demo mode shows the AGPL source offer of the running version,
  // so it refuses to start without a valid SOURCE_REF (LW-NFR-OPS-004).
  if (c.DEMO_MODE === '1' && (!c.SOURCE_REF || !SOURCE_REF_PATTERN.test(c.SOURCE_REF))) {
    fail('DEMO_MODE=1 requires SOURCE_REF (a full or abbreviated commit id, or a release tag)');
  }

  return { ...c, auth, policy };
}
