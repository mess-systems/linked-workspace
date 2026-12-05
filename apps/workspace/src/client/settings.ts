// SPDX-License-Identifier: AGPL-3.0-only
/**
 * L-08: Settings window (gear in the top bar + palette command), Agent tab:
 * Base URL / Model / API key (write-only) / Test connection / Save / Delete
 * key. Env-provided fields are read-only with a note. Non-admin users get 403
 * and see "the administrator configures the agent" in the Agent dock.
 */
import { toastApi } from './ui/toast.js';
import { humanizeError } from './ui/dialogs.js';
import { tr } from './i18n.js';
import type { CollabContext } from './context.js';

type Summary = {
  baseUrl: string | null;
  model: string | null;
  hasKey: boolean;
  maxOutputTokens: number | null;
  source: 'env' | 'settings' | 'none';
  fieldSources: { baseUrl: string; model: string; apiKey: string; maxOutputTokens: string };
};

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, body };
}

export function installSettings(collab: CollabContext): void {
  const btn = $('btn-settings');
  const modal = $('settings-modal');
  if (!btn || !modal) return;
  const closeBtn = $('settings-modal-close');
  const setOpen = (open: boolean): void => {
    modal.classList.toggle('open', open);
    modal.hidden = !open;
    if (open) void load();
  };
  btn.addEventListener('click', () => setOpen(true));
  closeBtn?.addEventListener('click', () => setOpen(false));
  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) setOpen(false);
  });
  window.addEventListener('lw:open-settings', () => setOpen(true));

  async function load(): Promise<void> {
    const { status, body } = await fetchJson<{ error?: string } & Summary>('/api/settings/agent');
    if (status === 403) {
      // Non-admin: hide the agent tab, show the admin note.
      document.getElementById('settings-agent-tab')?.setAttribute('hidden', '');
      const note = $('settings-admin-note');
      if (note) {
        note.hidden = false;
        note.textContent = tr('settings.adminOnly');
      }
      return;
    }
    const s = body as Summary;
    const baseUrl = $('set-base-url') as HTMLInputElement | null;
    const model = $('set-model') as HTMLInputElement | null;
    const key = $('set-apikey') as HTMLInputElement | null;
    if (baseUrl) {
      baseUrl.value = s.baseUrl ?? '';
      baseUrl.readOnly = s.fieldSources.baseUrl === 'env';
    }
    if (model) {
      model.value = s.model ?? '';
      model.readOnly = s.fieldSources.model === 'env';
    }
    if (key) {
      key.value = '';
      key.placeholder = s.hasKey ? tr('settings.keySet') : '';
      key.readOnly = s.fieldSources.apiKey === 'env';
    }
    const maxTokens = $('set-max-tokens') as HTMLInputElement | null;
    if (maxTokens) {
      maxTokens.value = s.maxOutputTokens !== null ? String(s.maxOutputTokens) : '';
      maxTokens.readOnly = s.fieldSources.maxOutputTokens === 'env';
    }
    for (const [id, field] of [['set-env-base-url', 'baseUrl'], ['set-env-model', 'model'], ['set-env-key', 'apiKey'], ['set-env-max-tokens', 'maxOutputTokens']] as const) {
      const el = $(id);
      if (el) el.hidden = s.fieldSources[field] !== 'env';
    }
    const del = $('set-delete-key');
    if (del) (del as HTMLButtonElement).disabled = !s.hasKey || s.fieldSources.apiKey === 'env';
  }

  $('set-test')?.addEventListener('click', () => {
    void (async () => {
      const baseUrl = ($('set-base-url') as HTMLInputElement).value.trim();
      const model = ($('set-model') as HTMLInputElement).value.trim();
      const apiKey = ($('set-apikey') as HTMLInputElement).value;
      const res = await fetchJson<{
        ok: boolean;
        latencyMs: number;
        modelFound: boolean;
        errorKind: string;
      }>('/api/settings/agent/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ baseUrl, model, apiKey }),
      });
      const r = res.body;
      const statusEl = $('set-test-result');
      if (statusEl) {
        if (res.status === 200 && r.ok) {
          statusEl.textContent = tr('settings.testOk', { ms: r.latencyMs });
          statusEl.className = 'settings-test-result ok';
        } else if (res.status === 200) {
          statusEl.textContent = tr(`settings.testFail.${r.errorKind}`, { ms: r.latencyMs });
          statusEl.className = 'settings-test-result fail';
        } else {
          statusEl.textContent = humanizeError(res.body);
          statusEl.className = 'settings-test-result fail';
        }
      }
    })().catch((e) => toastApi.error(humanizeError(e)));
  });

  $('set-save')?.addEventListener('click', () => {
    void (async () => {
      const baseUrl = ($('set-base-url') as HTMLInputElement).value.trim();
      const model = ($('set-model') as HTMLInputElement).value.trim();
      const apiKey = ($('set-apikey') as HTMLInputElement).value;
      const maxTokensRaw = ($('set-max-tokens') as HTMLInputElement).value.trim();
      const res = await fetchJson<{ ok?: boolean; settings?: Summary }>('/api/settings/agent', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ baseUrl, model, apiKey, maxOutputTokens: maxTokensRaw === '' ? null : maxTokensRaw }),
      });
      if (res.status !== 200) {
        toastApi.error(res.status === 403 ? tr('settings.adminOnly') : humanizeError(res.body));
        return;
      }
      toastApi.success(tr('settings.saved'));
      window.dispatchEvent(new Event('lw:agent-settings-changed'));
      await load();
    })().catch((e) => toastApi.error(humanizeError(e)));
  });

  $('set-delete-key')?.addEventListener('click', () => {
    void (async () => {
      const res = await fetchJson('/api/settings/agent', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deleteKey: true }),
      });
      if (res.status !== 200) {
        toastApi.error(res.status === 403 ? tr('settings.adminOnly') : humanizeError(res.body));
        return;
      }
      toastApi.success(tr('settings.keyDeleted'));
      window.dispatchEvent(new Event('lw:agent-settings-changed'));
      await load();
    })().catch((e) => toastApi.error(humanizeError(e)));
  });
}

/** L-08: called from the agent dock — non-admins see the admin note. */
export async function probeSettingsAccess(): Promise<'ok' | 'forbidden'> {
  try {
    const res = await fetch('/api/settings/agent');
    return res.status === 403 ? 'forbidden' : 'ok';
  } catch {
    return 'ok';
  }
}
