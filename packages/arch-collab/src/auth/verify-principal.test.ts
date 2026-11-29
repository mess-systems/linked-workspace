// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { IncomingMessage } from 'node:http';
import { createHmac } from 'node:crypto';
import { verifyPrincipal } from './verify-principal.js';

function makeReq(headers: Record<string, string>): IncomingMessage {
  return {
    headers,
    socket: {},
  } as IncomingMessage;
}

function makeJwt(payload: Record<string, unknown>, secret: string): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const enc = (value: unknown): string =>
    Buffer.from(JSON.stringify(value))
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  const headerPart = enc(header);
  const payloadPart = enc(payload);
  const sig = createHmac('sha256', secret)
    .update(`${headerPart}.${payloadPart}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${headerPart}.${payloadPart}.${sig}`;
}

describe('verifyPrincipal', () => {
  it('uses proxy headers when present', () => {
    process.env.COLLAB_TRUST_PROXY_HEADERS = '1';
    const principal = verifyPrincipal(
      makeReq({
        'x-principal-id': 'alice',
        'x-principal-role': 'architect',
        'x-principal-type': 'human',
      }),
    );

    expect(principal).toEqual({
      type: 'human',
      id: 'alice',
      role: 'architect',
      authenticated: true,
    });
  });

  it('uses jwt principal and enforces exp/nbf', () => {
    process.env.COLLAB_TRUST_PROXY_HEADERS = '0';
    process.env.COLLAB_JWT_SECRET = 'test-secret';
    const now = Math.floor(Date.now() / 1000);
    const valid = makeJwt({ sub: 'alice', role: 'architect', exp: now + 60 }, 'test-secret');
    const principal = verifyPrincipal(
      makeReq({
        authorization: `Bearer ${valid}`,
      }),
    );
    expect(principal.id).toBe('alice');
    expect(principal.authenticated).toBe(true);

    const expired = makeJwt({ sub: 'alice', role: 'architect', exp: now - 1 }, 'test-secret');
    const denied = verifyPrincipal(
      makeReq({
        authorization: `Bearer ${expired}`,
      }),
    );
    expect(denied.type).toBe('anonymous');
  });

  it('falls back to anonymous', () => {
    process.env.COLLAB_TRUST_PROXY_HEADERS = '0';
    process.env.COLLAB_JWT_SECRET = '';
    const principal = verifyPrincipal(makeReq({}));
    expect(principal.type).toBe('anonymous');
    expect(principal.authenticated).toBe(false);
  });
});
