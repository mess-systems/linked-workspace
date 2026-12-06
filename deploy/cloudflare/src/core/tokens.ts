// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Session identity for the public demo (platform neutral).
 *
 * - Session id: 128 random bits, base64url.
 * - Browser cookie `__Host-lw-demo=<id>.<expires>.<mac>` where mac is
 *   HMAC-SHA-256 over `cookie:<id>.<expires>` with the Worker secret SESSION_KEY.
 * - MCP address token `<id>.<mac>` with a different HMAC label (`mcp:<id>`), so a
 *   leaked MCP address does not give browser access and the other way round.
 */

const te = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function base64UrlDecode(s: string): Uint8Array {
  const b64 = s.replaceAll('-', '+').replaceAll('_', '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hmacSha256Hex(key: string, data: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey('raw', te.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', cryptoKey, te.encode(data)));
}

export async function sha256Hex(data: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', te.encode(data)));
}

export function newSessionId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export const COOKIE_NAME = '__Host-lw-demo';

export type CookieCheck =
  | { ok: true; id: string; expires: number }
  | { ok: false; reason: 'malformed' | 'bad-mac'; id?: string }
  | { ok: false; reason: 'expired'; id: string; expires: number };

export async function makeCookieValue(id: string, expires: number, sessionKey: string): Promise<string> {
  const mac = await hmacSha256Hex(sessionKey, `cookie:${id}.${expires}`);
  return `${id}.${expires}.${mac}`;
}

export async function checkCookieValue(value: string, sessionKey: string, now: number): Promise<CookieCheck> {
  const parts = value.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed' };
  const [id, expiresStr, mac] = parts as [string, string, string];
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) return { ok: false, reason: 'malformed' };
  const expires = Number(expiresStr);
  if (!Number.isFinite(expires)) return { ok: false, reason: 'malformed' };
  const expected = await hmacSha256Hex(sessionKey, `cookie:${id}.${expires}`);
  const a = te.encode(mac);
  const b = te.encode(expected);
  if (a.length !== b.length || !crypto.subtle.timingSafeEqual?.(a, b)) {
    // timingSafeEqual may be absent; fall back to constant-time-ish compare
    if (a.length !== b.length) return { ok: false, reason: 'bad-mac' };
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
    if (diff !== 0) return { ok: false, reason: 'bad-mac' };
  }
  if (expires <= now) return { ok: false, reason: 'expired', id, expires };
  return { ok: true, id, expires };
}

export async function makeMcpToken(id: string, sessionKey: string): Promise<string> {
  const mac = await hmacSha256Hex(sessionKey, `mcp:${id}`);
  return `${id}.${mac}`;
}

export async function checkMcpToken(token: string, sessionKey: string): Promise<{ ok: true; id: string } | { ok: false }> {
  const dot = token.indexOf('.');
  if (dot <= 0) return { ok: false };
  const id = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) return { ok: false };
  const expected = await hmacSha256Hex(sessionKey, `mcp:${id}`);
  const a = te.encode(mac);
  const b = te.encode(expected);
  if (a.length !== b.length) return { ok: false };
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  if (diff !== 0) return { ok: false };
  return { ok: true, id };
}

/** Keyed hash of a visitor address: only the hash is stored (AC-8). */
export async function addressHash(ip: string, sessionKey: string): Promise<string> {
  return hmacSha256Hex(sessionKey, `addr:${ip}`);
}

export function parseCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}
