// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Platform-neutral request router of the demo Worker.
 *
 * - GET / without a valid session cookie returns the start page (Turnstile + Start demo).
 * - POST /start carries the Turnstile token; checks run in this order and never skip:
 *   secrets configured (AC-11), per-address burst limit, Siteverify (success, hostname,
 *   not reused; AC-2), then the Admission object for a slot (AC-5, AC-8, AC-9).
 * - Every other path with a valid cookie is forwarded to that session's backend with
 *   the Cookie, Authorization, CF-* and X-Forwarded-* headers removed.
 * - /mcp/<session>.<mac> is forwarded to the same session with the path rewritten to /mcp;
 *   a wrong or expired address is answered here and never reaches a backend (AC-14).
 */
import type { Admission } from './admission-port.js';
import { renderStartPage, renderStatusPage, htmlResponse, type StatusKind } from './pages.js';
import {
  COOKIE_NAME,
  addressHash,
  checkCookieValue,
  checkMcpToken,
  makeCookieValue,
  makeMcpToken,
  newSessionId,
  parseCookie,
  sha256Hex,
} from './tokens.js';
import type { BurstLimiter, TurnstileVerifier } from './turnstile.js';
import type { Clock } from './clock.js';
import type { DemoLimits } from './limits.js';
import type { SessionFactory, SessionHandle } from './backend.js';

export interface DemoConfig {
  limits: DemoLimits;
  /** Manual stop switch: /start answers the paused page (AC-9 page). */
  demoPaused: boolean;
  turnstileSecret: string;
  sessionKey: string;
  /** Public Turnstile site key (a placeholder in the repository). */
  turnstileSiteKey: string;
  /** Hostname checked against the Siteverify response. */
  demoHost: string;
  /** Base of MCP addresses of the internal demo, e.g. the host demo.gov.ext.svc.mess.systems over HTTPS */
  mcpBaseUrl: string;
  sourceRef: string;
}

export interface RouterDeps {
  config: DemoConfig;
  clock: Clock;
  admission: Admission;
  verifier: TurnstileVerifier;
  burst: BurstLimiter;
  sessions: SessionFactory;
  /** Local test mode: pre-fill a fixed check token on the start page and accept it repeatedly. */
  testToken?: string;
}

/** Headers removed before a request is forwarded into a session container. */
const STRIPPED_HEADERS = ['cookie', 'authorization', 'cf-', 'x-forwarded-'];

function cleanHeaders(req: Request): Headers {
  const h = new Headers(req.headers);
  const names: string[] = [];
  h.forEach((_value, name) => names.push(name));
  for (const name of names) {
    const lower = name.toLowerCase();
    if (lower === 'cookie' || lower === 'authorization' || lower.startsWith('cf-') || lower.startsWith('x-forwarded-')) {
      h.delete(name);
    }
  }
  return h;
}

function clientIp(req: Request): string {
  return req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
}

async function readStartToken(req: Request): Promise<string> {
  let text: string;
  try {
    text = await req.text();
  } catch {
    return '';
  }
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>;
      return typeof body['cf-turnstile-response'] === 'string' ? body['cf-turnstile-response'] : '';
    } catch {
      return '';
    }
  }
  const params = new URLSearchParams(text);
  return params.get('cf-turnstile-response') ?? '';
}

export interface Router {
  (req: Request): Promise<Response>;
  /** Live session handles, exposed for the local dev server's WebSocket proxy. */
  handles: Map<string, SessionHandle>;
}

export function createRouter(deps: RouterDeps): Router {
  const { config, clock, admission } = deps;

  const status = (kind: StatusKind, req: Request, statusCode: number, extraHeaders?: Record<string, string>): Response => {
    const headers: Record<string, string> = { ...extraHeaders };
    // The page reloads itself with a script (location.reload keeps the #fragment),
    // so no HTTP Refresh header is sent.
    const refreshSeconds = headers['refresh'] ? Number(headers['refresh']) : undefined;
    delete headers['refresh'];
    // AC-6: an ended session must clear the cookie, otherwise "Start a new session"
    // sends the still-valid cookie and loops back into the 410 page.
    if (kind === 'ended') headers['set-cookie'] = `${COOKIE_NAME}=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
    return htmlResponse(
      renderStatusPage(kind, {
        acceptLanguage: req.headers.get('accept-language'),
        sourceRef: config.sourceRef,
        retryAfterSeconds: headers['retry-after'] ? Number(headers['retry-after']) : undefined,
        refreshSeconds,
      }),
      statusCode,
      headers,
    );
  };

  const startPage = (req: Request, checkFailed = false): Response =>
    htmlResponse(
      renderStartPage({
        acceptLanguage: req.headers.get('accept-language'),
        siteKey: config.turnstileSiteKey,
        sourceRef: config.sourceRef,
        checkFailed,
        testToken: deps.testToken,
      }),
      200,
    );

  const handles = new Map<string, SessionHandle>();

  async function handleStart(req: Request): Promise<Response> {
    const now = clock.now();
    if (config.demoPaused) return status('paused', req, 503);
    // AC-11: missing secrets refuse every start; the check is never skipped.
    if (!config.turnstileSecret || !config.sessionKey) return status('not-configured', req, 503);

    const ip = clientIp(req);
    // Privacy: the burst limit is keyed by the keyed address hash, never the raw IP.
    const addrHash = await addressHash(ip, config.sessionKey);
    if (!(await deps.burst.allow(`start:${addrHash}`, now))) return status('too-many-starts', req, 429);

    const token = await readStartToken(req);
    // AC-2: no token, wrong token, expired token or a reused token all refuse the start.
    if (!token) return startPage(req, true);
    // Local test mode only: the pre-filled test token may start several sessions.
    const isTestToken = deps.testToken !== undefined && token === deps.testToken;
    if (!isTestToken) {
      const tokenHash = await sha256Hex(token);
      if (!(await admission.consumeToken(tokenHash, now))) return startPage(req, true);
    }

    const verification = await deps.verifier.verify(token, ip);
    if (!verification.success || verification.hostname !== config.demoHost) return startPage(req, true);

    const sessionId = newSessionId();
    const acquired = await admission.acquire(sessionId, addrHash, now);
    if (!acquired.ok) {
      if (acquired.kind === 'full') return status('full', req, 503, { 'retry-after': String(acquired.retryAfterSeconds) });
      return status('paused', req, 503, { 'retry-after': String(acquired.retryAfterSeconds) });
    }
    // The daily per-address count is recorded only after a slot was acquired, so a
    // start refused as full or paused does not burn the visitor's daily quota (AC-8).
    if (!(await admission.recordStart(addrHash, now))) {
      await admission.end(sessionId, now, 'start-limit');
      return status('too-many-starts', req, 429);
    }

    const mcpToken = await makeMcpToken(sessionId, config.sessionKey);
    const mcpUrl = `${config.mcpBaseUrl}/mcp/${mcpToken}`;
    let handle: SessionHandle;
    try {
      handle = await deps.sessions.create(sessionId, { mcpUrl, sourceRef: config.sourceRef, demoHost: config.demoHost, deadline: acquired.deadline });
    } catch {
      await admission.end(sessionId, clock.now(), 'backend-failed');
      return status('starting', req, 503, { refresh: '3' });
    }
    handles.set(sessionId, handle);

    const cookie = await makeCookieValue(sessionId, acquired.deadline, config.sessionKey);
    return new Response(null, {
      status: 303,
      headers: {
        location: '/',
        'set-cookie': `${COOKIE_NAME}=${cookie}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.max(1, Math.floor((acquired.deadline - now) / 1000))}`,
      },
    });
  }

  async function proxyToSession(req: Request, sessionId: string): Promise<Response> {
    const state = await admission.touch(sessionId, clock.now());
    if (state === 'ended') {
      const handle = handles.get(sessionId);
      handles.delete(sessionId);
      void handle; // the platform destroys the container at its deadline; locally the process is reaped by the backend
      return status('ended', req, 410);
    }
    if (state === 'unknown') return status('ended', req, 410);
    const handle = handles.get(sessionId) ?? (await deps.sessions.create(sessionId, {
      mcpUrl: `${config.mcpBaseUrl}/mcp/${await makeMcpToken(sessionId, config.sessionKey)}`,
      sourceRef: config.sourceRef,
      demoHost: config.demoHost,
      deadline: 0,
    }));
    handles.set(sessionId, handle);
    // Cold start: while the container boots, show the starting page and let the
    // browser retry (LW-UI-027); the start times out with a retry after 60 s.
    if (!(await handle.ready())) {
      return status('starting', req, 202, { refresh: '2' });
    }
    const url = new URL(req.url);
    const target = new Request(url, {
      method: req.method,
      headers: cleanHeaders(req),
      body: req.body,
      redirect: 'manual',
      duplex: 'half',
    } as RequestInit);
    return handle.fetch(target);
  }

  async function handleMcp(req: Request, token: string): Promise<Response> {
    const checked = await checkMcpToken(token, config.sessionKey);
    if (!checked.ok) return new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Not found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    const state = await admission.touch(checked.id, clock.now());
    if (state !== 'active') return new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Not found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    const handle = handles.get(checked.id) ?? (await deps.sessions.create(checked.id, {
      mcpUrl: `${config.mcpBaseUrl}/mcp/${token}`,
      sourceRef: config.sourceRef,
      demoHost: config.demoHost,
      deadline: 0,
    }));
    handles.set(checked.id, handle);
    if (!(await handle.ready())) {
      return new Response(JSON.stringify({ code: 'STARTING', message: 'Session is starting' }), { status: 503, headers: { 'content-type': 'application/json', 'retry-after': '2' } });
    }
    const url = new URL(req.url);
    const target = new Request(`${url.origin}/mcp`, {
      method: req.method,
      headers: cleanHeaders(req),
      body: req.body,
      duplex: 'half',
    } as RequestInit);
    return handle.fetch(target);
  }

  const handle = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    if (url.pathname === '/__health') {
      return new Response(JSON.stringify({ status: 'ok', worker: 'lw-demo' }), { headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname.startsWith('/mcp/')) {
      return handleMcp(req, decodeURIComponent(url.pathname.slice('/mcp/'.length)));
    }
    if (url.pathname === '/start' && req.method === 'POST') {
      return handleStart(req);
    }
    if (url.pathname === '/start') return startPage(req);

    const cookie = parseCookie(req.headers.get('cookie'), COOKIE_NAME);
    if (cookie) {
      const check = await checkCookieValue(cookie, config.sessionKey, clock.now());
      if (check.ok) {
        return proxyToSession(req, check.id);
      }
      // A well-formed but expired cookie: the session has ended (AC-6, AC-7);
      // release the lease here too, so the place frees even without a new start.
      if (check.reason === 'expired') {
        await admission.end(check.id, clock.now(), 'expired');
        return status('ended', req, 410);
      }
    }
    if (url.pathname === '/' || !url.pathname.includes('.')) {
      return startPage(req);
    }
    return new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Not found' }), { status: 404, headers: { 'content-type': 'application/json' } });
  };
  handle.handles = handles;
  return handle;
}
