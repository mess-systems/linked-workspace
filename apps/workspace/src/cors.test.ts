// SPDX-License-Identifier: AGPL-3.0-only
// LW-NFR-SEC-006: CORS origin is never "*" when AUTH_MODE is oidc or proxy-headers.
// In no-auth mode the origin is limited to the configured local interface.
import { describe, expect, it } from 'vitest';
import { loadServerConfig } from './config.js';

/** Mirror of the CORS logic in main.ts — extracted for testing. */
function corsOriginFor(authMode: string, envOrigin: string | undefined, port: number): string {
  if (authMode === 'no-auth') {
    return envOrigin || `http://127.0.0.1:${port}`;
  }
  return envOrigin || '';
}

describe('LW-NFR-SEC-006 CORS by AUTH_MODE', () => {
  it('no-auth: origin defaults to local interface, never "*"', () => {
    const origin = corsOriginFor('no-auth', undefined, 8080);
    expect(origin).not.toBe('*');
    expect(origin).toBe('http://127.0.0.1:8080');
  });

  it('oidc: origin is empty (no ACAO header) without explicit config', () => {
    const origin = corsOriginFor('oidc', undefined, 8080);
    expect(origin).toBe('');
    expect(origin).not.toBe('*');
  });

  it('proxy-headers: origin is empty without explicit config', () => {
    const origin = corsOriginFor('proxy-headers', undefined, 8080);
    expect(origin).toBe('');
    expect(origin).not.toBe('*');
  });

  it('explicit COLLAB_AGENT_CORS_ORIGIN is respected in any mode', () => {
    expect(corsOriginFor('oidc', 'https://app.example.com', 8080)).toBe('https://app.example.com');
    expect(corsOriginFor('no-auth', 'https://app.example.com', 8080)).toBe('https://app.example.com');
  });

  it('loadServerConfig defaults AUTH_MODE to no-auth', () => {
    const cfg = loadServerConfig({});
    expect(cfg.auth.mode).toBe('no-auth');
  });

  it('loadServerConfig rejects empty AUTH_MODE', () => {
    expect(() => loadServerConfig({ AUTH_MODE: '' })).toThrow(/configuration error/);
  });
});
