// SPDX-License-Identifier: AGPL-3.0-only
import { createSign, generateKeyPairSync } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthProvider } from './auth.js';

function reqWithHeaders(headers: Record<string, string>): IncomingMessage {
  return { headers } as unknown as IncomingMessage;
}

const b64url = (s: string): string => Buffer.from(s).toString('base64url');

describe('auth providers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('no-auth gives a local full-access principal without network', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const auth = createAuthProvider({ mode: 'no-auth' });
    const p = await auth.authenticate(reqWithHeaders({}));
    expect(p.authenticated).toBe(false);
    expect(p.type).toBe('human');
    expect(p.role).toBe('admin');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('proxy-headers reads identity headers when enabled', async () => {
    const auth = createAuthProvider({ mode: 'proxy-headers' });
    const p = await auth.authenticate(
      reqWithHeaders({ 'x-principal-id': 'alice', 'x-principal-role': 'editor', 'x-principal-type': 'human' }),
    );
    expect(p).toMatchObject({ id: 'alice', role: 'editor', type: 'human', authenticated: true });
    const anon = await auth.authenticate(reqWithHeaders({}));
    expect(anon.type).toBe('anonymous');
  });

  it('oidc verifies RS256 against JWKS and rejects a bad signature', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>), kid: 'k1', alg: 'RS256', use: 'sig' };
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ keys: [jwk] }) }));

    const claims = {
      sub: 'bob',
      iss: 'https://issuer.example.com',
      aud: 'linked-workspace',
      role: 'editor',
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    const sign = (payload: Record<string, unknown>): string => {
      const h = b64url(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
      const p = b64url(JSON.stringify(payload));
      const signer = createSign('RSA-SHA256');
      signer.update(`${h}.${p}`);
      return `${h}.${p}.${signer.sign(privateKey).toString('base64url')}`;
    };

    const auth = createAuthProvider({
      mode: 'oidc',
      issuer: 'https://issuer.example.com',
      audience: 'linked-workspace',
      jwksUrl: 'https://issuer.example.com/jwks',
    });

    const good = await auth.authenticate(reqWithHeaders({ authorization: `Bearer ${sign(claims)}` }));
    expect(good).toMatchObject({ id: 'bob', role: 'editor', authenticated: true });

    const tampered = sign(claims).slice(0, -4) + 'AAAA';
    const bad = await auth.authenticate(reqWithHeaders({ authorization: `Bearer ${tampered}` }));
    expect(bad.type).toBe('anonymous');

    const wrongAud = await auth.authenticate(
      reqWithHeaders({ authorization: `Bearer ${sign({ ...claims, aud: 'other' })}` }),
    );
    expect(wrongAud.type).toBe('anonymous');
  });
});
