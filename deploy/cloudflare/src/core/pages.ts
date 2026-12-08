// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Plain HTML+CSS pages served by the Worker: the start page with the Turnstile
 * widget and the status pages (starting, session ended, full, too many starts,
 * paused until next month, not configured). Brand tokens of the repository
 * (docs/branding.md), light theme as in the Figma frames LW-UI-025 to LW-UI-032.
 */
import { pickLang, workerCatalogs, wt, type WorkerLang } from './i18n.js';

const SOURCE_REPO = 'https://github.com/mess-systems/linked-workspace';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const MARK_SVG =
  '<svg width="24" height="24" viewBox="0 0 32 32" fill="none" role="img" aria-label="mess.systems"><rect width="32" height="32" rx="7" fill="#1F2328"/><path d="M6.9 21V14.3A3.1 3.1 0 0 1 13.1 14.3V21M13.1 14.3A3.1 3.1 0 0 1 19.3 14.3V21" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24.3" cy="20.2" r="2.3" fill="#E5482D"/></svg>';

const CSS = `
:root {
  --ms-paper-0: #FFFFFF; --ms-paper-50: #FAF9F6; --ms-paper-100: #F1EEE6; --ms-paper-200: #E4DFD3;
  --ms-ink-900: #1F2328; --ms-ink-600: #424A53; --ms-ink-400: #818B98;
  --ms-link-600: #0B5CAD; --ms-signal-700: #C2341A; --ms-amber-100: #F7ECD9;
  --border: var(--ms-paper-200); --text: var(--ms-ink-900); --muted: var(--ms-ink-600);
  --font-sans: 'IBM Plex Sans', system-ui, sans-serif; --font-mono: 'IBM Plex Mono', ui-monospace, monospace;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body { background: var(--ms-paper-50); color: var(--text); font-family: var(--font-sans); font-size: 15px; display: flex; flex-direction: column; min-height: 100vh; }
a { color: var(--ms-link-600); text-decoration: none; }
a:hover { text-decoration: underline; }
.topbar { height: 48px; background: var(--ms-paper-0); border-bottom: 1px solid var(--border); display: flex; align-items: center; gap: 10px; padding: 0 16px; flex: none; }
.topbar .product { font-family: var(--font-mono); font-size: 12px; letter-spacing: 0.08em; color: var(--text); }
.topbar .badge { font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; border: 1px solid var(--border); border-radius: 999px; padding: 3px 8px; color: var(--muted); }
.topbar .spacer { flex: 1; }
.topbar .source { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 32px 16px; }
.card { width: 520px; max-width: 100%; background: var(--ms-paper-0); border: 1px solid var(--border); border-radius: 12px; padding: 32px; text-align: center; box-shadow: 0 1px 2px rgba(31,35,40,0.04); }
.card h1 { font-size: 22px; margin: 0 0 10px; font-weight: 600; }
.card .body { color: var(--muted); margin: 0 0 20px; line-height: 1.5; }
.turnstile-box { border: 1px solid var(--border); border-radius: 8px; min-height: 65px; display: flex; align-items: center; justify-content: center; margin-bottom: 16px; background: var(--ms-paper-50); }
.btn { display: inline-block; background: var(--ms-ink-900); color: var(--ms-paper-50); border: 1px solid var(--ms-ink-900); border-radius: 8px; padding: 9px 22px; font-family: var(--font-sans); font-size: 14px; font-weight: 500; cursor: pointer; text-decoration: none; }
.btn:hover { text-decoration: none; opacity: 0.92; }
.btn.secondary { background: var(--ms-paper-0); color: var(--text); border-color: var(--border); }
.note { color: var(--muted); font-size: 12.5px; margin: 16px 0 0; line-height: 1.5; }
.check-failed { color: var(--ms-signal-700); font-size: 13.5px; margin: 0 0 14px; font-weight: 500; }
.status-icon { width: 44px; height: 44px; border-radius: 50%; background: var(--ms-amber-100); display: inline-flex; align-items: center; justify-content: center; margin-bottom: 14px; color: var(--ms-ink-600); }
.hint { display: inline-block; font-family: var(--font-mono); font-size: 11.5px; background: var(--ms-paper-100); border-radius: 6px; padding: 4px 10px; color: var(--muted); margin-bottom: 16px; }
.progress { height: 4px; border-radius: 2px; background: var(--ms-paper-200); overflow: hidden; margin: 0 0 18px; }
.progress > div { height: 100%; width: 40%; background: var(--ms-link-600); border-radius: 2px; animation: slide 1.4s ease-in-out infinite; }
@keyframes slide { 0% { margin-left: -40%; } 100% { margin-left: 100%; } }
.footer { height: 28px; background: var(--ms-paper-100); border-top: 1px solid var(--border); display: flex; align-items: center; gap: 8px; padding: 0 13px; font-family: var(--font-mono); font-size: 11px; color: var(--muted); flex: none; }
.footer .tag { color: var(--text); font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; }
.footer .sep { color: var(--border); }
.footer a { color: var(--ms-link-600); }
.footer .ref { color: var(--muted); }
`;

function shell(lang: WorkerLang, sourceRef: string, content: string, refreshSeconds?: number): string {
  const c = workerCatalogs[lang];
  // Reload via script, not meta refresh: location.reload() keeps the URL
  // fragment (#model/...), a meta refresh would drop it.
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>linked-workspace - ${esc(wt(c, 'demo.topbar.badge'))}</title>
<style>${CSS}</style>
</head>
<body>
<header class="topbar">
  ${MARK_SVG}
  <span class="product">${esc(wt(c, 'demo.topbar.product'))}</span>
  <span class="badge">${esc(wt(c, 'demo.topbar.badge'))}</span>
  <span class="spacer"></span>
  <a class="source" href="${SOURCE_REPO}/tree/${esc(sourceRef)}" target="_blank" rel="noopener noreferrer">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
    ${esc(wt(c, 'demo.topbar.source'))}
  </a>
</header>
<main>${content}</main>
<footer class="footer">
  <span class="tag">${esc(wt(c, 'demo.footer.tag'))}</span>
  <span>${esc(wt(c, 'demo.footer.data'))}</span>
  <span class="sep">|</span>
  <a href="${SOURCE_REPO}/blob/${esc(sourceRef)}/LICENSE" target="_blank" rel="noopener noreferrer">${esc(wt(c, 'demo.footer.licence'))}</a>
  <span class="sep">|</span>
  <a href="${SOURCE_REPO}/tree/${esc(sourceRef)}" target="_blank" rel="noopener noreferrer">${esc(wt(c, 'demo.footer.source'))} <span class="ref">${esc(sourceRef.slice(0, 8))}</span></a>
</footer>
${refreshSeconds ? `<script>setTimeout(function () { location.reload(); }, ${refreshSeconds * 1000});</script>` : ''}
</body>
</html>`;
}

export interface StartPageOptions {
  acceptLanguage: string | null;
  siteKey: string;
  sourceRef: string;
  /** Set when the previous check failed (LW-UI-026). */
  checkFailed?: boolean;
  /** Set in local e2e/dev mode to pre-fill a test token instead of the widget. */
  testToken?: string;
}

export function renderStartPage(opts: StartPageOptions): string {
  const lang = pickLang(opts.acceptLanguage);
  const c = workerCatalogs[lang];
  const failed = opts.checkFailed
    ? `<p class="check-failed" data-testid="start-check-failed">${esc(wt(c, 'demo.start.checkFailed'))}</p>`
    : '';
  const buttonLabel = opts.checkFailed ? wt(c, 'demo.start.tryAgain') : wt(c, 'demo.start.button');
  const tokenInput = opts.testToken ? `<input type="hidden" name="cf-turnstile-response" value="${esc(opts.testToken)}">` : '';
  const content = `<div class="card" data-testid="start-card">
  <h1>${esc(wt(c, 'demo.start.title'))}</h1>
  <p class="body">${esc(wt(c, 'demo.start.body'))}</p>
  <form method="POST" action="/start" id="start-form">
    <div class="turnstile-box" data-testid="turnstile-box">
      <div class="cf-turnstile" data-sitekey="${esc(opts.siteKey)}" data-response-field-name="cf-turnstile-response"></div>
      ${tokenInput}
    </div>
    ${failed}
    <button class="btn" type="submit" data-testid="btn-start-demo">${esc(buttonLabel)}</button>
  </form>
  <p class="note">${esc(wt(c, 'demo.start.note'))}</p>
</div>`;
  const page = shell(lang, opts.sourceRef, content);
  if (opts.testToken) return page; // no external widget in local test mode
  return page.replace(
    '</head>',
    '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>\n</head>',
  );
}

export type StatusKind = 'starting' | 'ended' | 'full' | 'too-many-starts' | 'paused' | 'not-configured';

export interface StatusPageOptions {
  acceptLanguage: string | null;
  sourceRef: string;
  retryAfterSeconds?: number;
  /** When set, the page reloads itself after this many seconds (cold start). */
  refreshSeconds?: number;
}

const STATUS_ICON: Record<StatusKind, string> = {
  starting: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.56"/><path d="M21 3v6h-6"/></svg>',
  ended: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12h6"/></svg>',
  full: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M21 11h-4M19 9v4"/></svg>',
  'too-many-starts': '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
  paused: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/><path d="M10 9v6M14 9v6"/></svg>',
  'not-configured': '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.8 1 1.55 1H21a2 2 0 1 1 0 4h-.09c-.75 0-1.31.4-1.55 1z"/></svg>',
};

/** Status kinds use hyphens in data-status; the i18n catalogs use camelCase keys. */
const STATUS_KEY: Record<StatusKind, string> = {
  starting: 'starting',
  ended: 'ended',
  full: 'full',
  'too-many-starts': 'tooMany',
  paused: 'paused',
  'not-configured': 'notConfigured',
};

export function renderStatusPage(kind: StatusKind, opts: StatusPageOptions): string {
  const lang = pickLang(opts.acceptLanguage);
  const c = workerCatalogs[lang];
  const p = `demo.status.${STATUS_KEY[kind]}`;
  const minutes = Math.max(1, Math.ceil((opts.retryAfterSeconds ?? 300) / 60));
  const hint = kind === 'full' ? wt(c, `${p}.hint`, { minutes }) : wt(c, `${p}.hint`);
  const actionHref = kind === 'ended' || kind === 'too-many-starts' || kind === 'full' || kind === 'starting' ? '/' : `${SOURCE_REPO}/tree/${esc(opts.sourceRef)}`;
  const actionExternal = kind === 'paused' || kind === 'not-configured';
  const progress = kind === 'starting' ? '<div class="progress" data-testid="status-progress"><div></div></div>' : '';
  const content = `<div class="card" data-testid="status-card" data-status="${esc(kind)}">
  <span class="status-icon">${STATUS_ICON[kind]}</span>
  <h1>${esc(wt(c, `${p}.title`))}</h1>
  <p class="body">${esc(wt(c, `${p}.body`))}</p>
  ${progress}
  <span class="hint" data-testid="status-hint">${esc(hint)}</span>
  <br>
  <a class="btn ${kind === 'paused' || kind === 'not-configured' ? 'secondary' : ''}" data-testid="status-action" href="${actionHref}"${actionExternal ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(wt(c, `${p}.action`))}</a>
</div>`;
  return shell(lang, opts.sourceRef, content, opts.refreshSeconds);
}

export function htmlResponse(html: string, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders },
  });
}
