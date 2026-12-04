// SPDX-License-Identifier: AGPL-3.0-only
import { createPublicKey, verify as cryptoVerify, type JsonWebKey } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { ANONYMOUS_PRINCIPAL, LOCAL_PRINCIPAL, type Principal } from './types.js';

export interface AuthProvider {
  readonly mode: string;
  authenticate(req: IncomingMessage): Promise<Principal>;
}

export type AuthConfig =
  | { mode: 'no-auth' }
  | { mode: 'proxy-headers' }
  | { mode: 'oidc'; issuer: string; audience: string; jwksUrl: string };

/** Default local mode: a full-access principal, no external calls. */
class NoAuthProvider implements AuthProvider {
  readonly mode = 'no-auth';
  async authenticate(): Promise<Principal> {
    return LOCAL_PRINCIPAL;
  }
}

/** Trusts gateway-injected identity headers (mode enabled explicitly at the edge). */
class ProxyHeadersProvider implements AuthProvider {
  readonly mode = 'proxy-headers';
  async authenticate(req: IncomingMessage): Promise<Principal> {
    const id = req.headers['x-principal-id'];
    if (typeof id !== 'string' || !id.trim()) return ANONYMOUS_PRINCIPAL;
    const role =
      typeof req.headers['x-principal-role'] === 'string' ? req.headers['x-principal-role'] : 'viewer';
    const typeRaw =
      typeof req.headers['x-principal-type'] === 'string' ? req.headers['x-principal-type'] : 'human';
    const type = typeRaw === 'agent' ? 'agent' : 'human';
    return { id: id.trim(), role: role.trim() || 'viewer', type, authenticated: true };
  }
}

type JwtClaims = {
  sub?: string;
  iss?: string;
  aud?: string | string[];
  role?: string;
  principal_type?: string;
  exp?: number;
  nbf?: number;
};

function b64urlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

function parseBearer(req: IncomingMessage): string | null {
  const raw = req.headers.authorization;
  if (!raw) return null;
  const [scheme, token] = raw.split(' ');
  if (!scheme || !token || scheme.toLowerCase() !== 'bearer') return null;
  return token.trim();
}

/** Verifies RS256 bearer tokens against a JWKS endpoint (Keycloak-compatible). */
class OidcProvider implements AuthProvider {
  readonly mode = 'oidc';
  private keys = new Map<string, JsonWebKey>();
  private fetchedAt = 0;

  constructor(private readonly cfg: { issuer: string; audience: string; jwksUrl: string }) {}

  private async loadKeys(): Promise<void> {
    if (this.keys.size > 0 && Date.now() - this.fetchedAt < 300_000) return;
    const res = await fetch(this.cfg.jwksUrl);
    if (!res.ok) throw new Error(`JWKS fetch failed: ${res.status}`);
    const body = (await res.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
    this.keys.clear();
    for (const k of body.keys ?? []) {
      if (k.kid) this.keys.set(k.kid, k);
    }
    this.fetchedAt = Date.now();
  }

  async authenticate(req: IncomingMessage): Promise<Principal> {
    const token = parseBearer(req);
    if (!token) return ANONYMOUS_PRINCIPAL;
    const parts = token.split('.');
    if (parts.length !== 3) return ANONYMOUS_PRINCIPAL;
    const [headerPart, payloadPart, signaturePart] = parts;
    let header: { alg?: string; kid?: string };
    let claims: JwtClaims;
    try {
      header = JSON.parse(b64urlToBuffer(headerPart!).toString('utf8'));
      claims = JSON.parse(b64urlToBuffer(payloadPart!).toString('utf8'));
    } catch {
      return ANONYMOUS_PRINCIPAL;
    }
    if (header.alg !== 'RS256') return ANONYMOUS_PRINCIPAL;
    try {
      await this.loadKeys();
      const jwk = header.kid ? this.keys.get(header.kid) : undefined;
      if (!jwk) return ANONYMOUS_PRINCIPAL;
      const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
      const ok = cryptoVerify(
        'RSA-SHA256',
        Buffer.from(`${headerPart}.${payloadPart}`),
        publicKey,
        b64urlToBuffer(signaturePart!),
      );
      if (!ok) return ANONYMOUS_PRINCIPAL;
    } catch {
      return ANONYMOUS_PRINCIPAL;
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.nbf === 'number' && now < claims.nbf) return ANONYMOUS_PRINCIPAL;
    if (typeof claims.exp === 'number' && now >= claims.exp) return ANONYMOUS_PRINCIPAL;
    if (claims.iss !== this.cfg.issuer) return ANONYMOUS_PRINCIPAL;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(this.cfg.audience)) return ANONYMOUS_PRINCIPAL;
    const sub = claims.sub?.trim();
    if (!sub) return ANONYMOUS_PRINCIPAL;
    return {
      type: claims.principal_type === 'agent' ? 'agent' : 'human',
      id: sub,
      role: claims.role?.trim() || 'viewer',
      authenticated: true,
    };
  }
}

export function createAuthProvider(config: AuthConfig): AuthProvider {
  switch (config.mode) {
    case 'no-auth':
      return new NoAuthProvider();
    case 'proxy-headers':
      return new ProxyHeadersProvider();
    case 'oidc':
      return new OidcProvider(config);
  }
}
