// SPDX-License-Identifier: AGPL-3.0-only
/**
 * UI session cookie for the browser (lw-chg-012-one-write-path).
 * Separates the editor from scripted REST callers; it is not authentication.
 */
import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { AuthProvider, Principal } from '@linked-workspace/arch-access';

export const UI_SESSION_COOKIE = 'lw_ui';

/** One random token per server process. */
export function createUiSessionToken(): string {
  return randomBytes(24).toString('base64url');
}

export function uiSessionSetCookie(token: string): string {
  return `${UI_SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/`;
}

export function parseCookieHeader(header: string | string[] | undefined): Record<string, string> {
  const raw = Array.isArray(header) ? header.join(';') : header ?? '';
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export function hasValidUiSession(req: IncomingMessage, token: string): boolean {
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[UI_SESSION_COOKIE] === token;
}

/**
 * When Origin is present it must match the request Host (same-origin UI).
 * Loopback Host may include a port; Origin always includes the scheme.
 */
export function originAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  if (typeof origin !== 'string' || !origin) return false;
  try {
    const o = new URL(origin);
    const host = req.headers.host;
    if (typeof host !== 'string' || !host) return false;
    return o.host === host;
  } catch {
    return false;
  }
}

export const REST_ANONYMOUS_AGENT: Principal = {
  type: 'agent',
  id: 'rest-anonymous',
  role: 'agent',
  authenticated: false,
};

/**
 * Resolve the REST principal. Authenticating providers keep their own result.
 * In no-auth mode a valid UI session cookie (and same-origin Origin when sent)
 * yields the local human; otherwise the caller is the rest-anonymous agent.
 */
export async function resolveRestPrincipal(
  auth: AuthProvider,
  req: IncomingMessage,
  uiToken: string,
): Promise<Principal> {
  if (auth.mode !== 'no-auth') {
    return auth.authenticate(req);
  }
  if (hasValidUiSession(req, uiToken) && originAllowed(req)) {
    return auth.authenticate(req);
  }
  return REST_ANONYMOUS_AGENT;
}
