// SPDX-License-Identifier: AGPL-3.0-only
/** lw-chg-019 demo mode: hide the built-in agent, show the demo footer with the
 * AGPL source offer and the "Connect your agent" panel with the session MCP address. */
import { tr } from './i18n.js';
import { toastApi } from './ui/toast.js';

type WorkspaceInfo = {
  name: string;
  demoMode?: boolean;
  sourceRef?: string | null;
  demoMcpUrl?: string | null;
};

const LICENCE_BASE = 'https://github.com/mess-systems/linked-workspace';

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Non-secure contexts (local http) may not expose the clipboard API.
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export async function mountDemoMode(): Promise<void> {
  let info: WorkspaceInfo;
  try {
    const res = await fetch('/api/workspace');
    if (!res.ok) return;
    info = (await res.json()) as WorkspaceInfo;
  } catch {
    return;
  }
  if (!info.demoMode) return;

  document.body.classList.add('demo-mode');

  // The Agent nav item is the default active one; in demo mode it is hidden, so
  // move the active marker to the first visible nav item.
  const agentNav = document.getElementById('settings-nav-agent');
  if (agentNav?.classList.contains('active')) {
    agentNav.classList.remove('active');
    document.querySelector('#settings-nav .settings-nav-item')?.classList.add('active');
  }

  // Footer with the AGPL-3.0-only source offer of the running version (AC-15).
  const footer = $('demo-footer');
  if (footer) {
    footer.hidden = false;
    const ref = info.sourceRef ?? '';
    const licence = $('demo-licence-link') as HTMLAnchorElement | null;
    const source = $('demo-source-link') as HTMLAnchorElement | null;
    const refEl = $('demo-source-ref');
    if (licence && ref) licence.href = `${LICENCE_BASE}/blob/${ref}/LICENSE`;
    if (source && ref) source.href = `${LICENCE_BASE}/tree/${ref}`;
    if (refEl && ref) refEl.textContent = ref;
  }

  // Status bar badge (the frame shows a session marker in the status bar).
  const badge = $('demo-session-badge');
  const badgeSep = $('demo-session-sep');
  if (badge) badge.hidden = false;
  if (badgeSep) badgeSep.hidden = false;

  // "Connect your agent" panel with the session MCP address (AC-14).
  const mcpUrl = info.demoMcpUrl ?? '';
  const btn = $('btn-connect-agent') as HTMLButtonElement | null;
  const panel = $('connect-agent-panel');
  if (mcpUrl && btn && panel) {
    btn.hidden = false;
    const urlEl = $('demo-mcp-url');
    const configEl = $('demo-mcp-config');
    if (urlEl) urlEl.textContent = mcpUrl;
    if (configEl) {
      configEl.textContent = JSON.stringify(
        { mcpServers: { 'linked-workspace': { url: mcpUrl } } },
        null,
        2,
      );
    }
    const open = (): void => {
      panel.hidden = false;
    };
    const close = (): void => {
      panel.hidden = true;
    };
    btn.addEventListener('click', () => (panel.hidden ? open() : close()));
    $('connect-agent-close')?.addEventListener('click', close);
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !panel.hidden) close();
    });
    const onCopy = (text: string): void => {
      void copyText(text).then((ok) => {
        if (ok) toastApi.success(tr('demo.panel.copied'));
        else toastApi.error(tr('toast.error.generic'));
      });
    };
    $('demo-mcp-copy')?.addEventListener('click', () => onCopy(mcpUrl));
    $('demo-copy-address')?.addEventListener('click', () => onCopy(mcpUrl));
    $('demo-copy-config')?.addEventListener('click', () => onCopy(configEl?.textContent ?? ''));
  }
}
