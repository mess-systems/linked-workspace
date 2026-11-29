// SPDX-License-Identifier: AGPL-3.0-only
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { TLSSocket } from 'node:tls';
import { ANONYMOUS_PRINCIPAL, type Principal } from './types.js';

type JwtClaims = {
  sub?: string;
  role?: string;
  principal_type?: string;
  principalType?: string;
  exp?: number;
  nbf?: number;
};

function base64UrlDecode(input: string): string | null {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  try {
    return Buffer.from(padded, 'base64').toString('utf8');
  } catch {
    return null;
  }
}

function parseBearerToken(req: IncomingMessage): string | null {
  const raw = req.headers.authorization;
  if (!raw) return null;
  const [scheme, token] = raw.split(' ');
  if (!scheme || !token) return null;
  if (scheme.toLowerCase() !== 'bearer') return null;
  return token.trim();
}

function verifyHmacSha256Jwt(token: string, secret: string): JwtClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) return null;

  const headerJson = base64UrlDecode(headerPart);
  if (!headerJson) return null;
  let header: { alg?: string };
  try {
    header = JSON.parse(headerJson) as { alg?: string };
  } catch {
    return null;
  }
  if (header.alg !== 'HS256') return null;

  const expected = createHmac('sha256', secret)
    .update(`${headerPart}.${payloadPart}`)
    .digest();
  const sigNormalized = signaturePart.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadded = sigNormalized.padEnd(Math.ceil(sigNormalized.length / 4) * 4, '=');
  const actual = Buffer.from(sigPadded, 'base64');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  const payloadJson = base64UrlDecode(payloadPart);
  if (!payloadJson) return null;
  try {
    return JSON.parse(payloadJson) as JwtClaims;
  } catch {
    return null;
  }
}

function principalFromProxyHeaders(req: IncomingMessage): Principal | null {
  if (process.env.COLLAB_TRUST_PROXY_HEADERS !== '1') return null;
  const id = req.headers['x-principal-id'];
  if (typeof id !== 'string' || !id.trim()) return null;
  const role = typeof req.headers['x-principal-role'] === 'string' ? req.headers['x-principal-role'] : 'viewer';
  const typeRaw =
    typeof req.headers['x-principal-type'] === 'string' ? req.headers['x-principal-type'] : 'human';
  const type = typeRaw === 'agent' ? 'agent' : 'human';
  return {
    id: id.trim(),
    role: role.trim() || 'viewer',
    type,
    authenticated: true,
  };
}

function principalFromMutualTls(req: IncomingMessage): Principal | null {
  const socket = req.socket as TLSSocket;
  if (!socket || typeof socket.getPeerCertificate !== 'function') return null;
  const cert = socket.getPeerCertificate();
  if (!cert || Object.keys(cert).length === 0) return null;
  const subject = cert.subject as { CN?: string } | undefined;
  const cn = subject?.CN?.trim();
  if (!cn) return null;
  return {
    type: 'agent',
    id: cn,
    role: 'agent',
    authenticated: true,
  };
}

function principalFromJwt(req: IncomingMessage): Principal | null {
  const token = parseBearerToken(req);
  if (!token) return null;
  const secret = process.env.COLLAB_JWT_SECRET;
  if (!secret) return null;
  const claims = verifyHmacSha256Jwt(token, secret);
  if (!claims) return null;
  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.nbf === 'number' && now < claims.nbf) return null;
  if (typeof claims.exp === 'number' && now >= claims.exp) return null;
  const sub = claims.sub?.trim();
  if (!sub) return null;
  const role = claims.role?.trim() || 'viewer';
  const typeClaim = claims.principal_type ?? claims.principalType;
  const type = typeClaim === 'agent' ? 'agent' : 'human';
  return {
    type,
    id: sub,
    role,
    authenticated: true,
  };
}

export function verifyPrincipal(req: IncomingMessage): Principal {
  return (
    principalFromJwt(req) ??
    principalFromProxyHeaders(req) ??
    principalFromMutualTls(req) ??
    ANONYMOUS_PRINCIPAL
  );
}
