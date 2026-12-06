// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { loadServerConfig } from './config.js';

describe('loadServerConfig', () => {
  it('defaults to no-auth and allow-all', () => {
    const c = loadServerConfig({});
    expect(c.auth.mode).toBe('no-auth');
    expect(c.policy.mode).toBe('allow-all');
    expect(c.PORT).toBe(8080);
  });

  it('allows PORT=0 for an ephemeral bind', () => {
    const c = loadServerConfig({ PORT: '0' });
    expect(c.PORT).toBe(0);
  });

  it('rejects an empty required auth mode', () => {
    expect(() => loadServerConfig({ AUTH_MODE: '' })).toThrow(/AUTH_MODE/);
  });

  it('rejects an unknown auth mode', () => {
    expect(() => loadServerConfig({ AUTH_MODE: 'magic' })).toThrow(/AUTH_MODE/);
  });

  it('requires OIDC fields when mode is oidc', () => {
    expect(() => loadServerConfig({ AUTH_MODE: 'oidc' })).toThrow(/OIDC_ISSUER/);
    const c = loadServerConfig({
      AUTH_MODE: 'oidc',
      OIDC_ISSUER: 'https://issuer.example.com',
      OIDC_AUDIENCE: 'linked-workspace',
      OIDC_JWKS_URL: 'https://issuer.example.com/jwks',
    });
    expect(c.auth.mode).toBe('oidc');
  });

  it('requires OPA_ALLOW_URL when mode is opa', () => {
    expect(() => loadServerConfig({ POLICY_MODE: 'opa' })).toThrow(/OPA_ALLOW_URL/);
    const c = loadServerConfig({ POLICY_MODE: 'opa', OPA_ALLOW_URL: 'http://127.0.0.1:8181/v1/data/arch/allow' });
    expect(c.policy.mode).toBe('opa');
  });
});
