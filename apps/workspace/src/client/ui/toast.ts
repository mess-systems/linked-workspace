// SPDX-License-Identifier: AGPL-3.0-only
/**
 * App toast notifications (L-02). Container `#toast-region` is aria-live;
 * info/success auto-close after 5s, errors stay until dismissed. Max 3 toasts.
 */
import { tr } from '../i18n.js';
import { setIcon } from './icons.js';

export type ToastKind = 'info' | 'success' | 'error';

const MAX_TOASTS = 3;
const AUTO_CLOSE_MS = 5000;

type Toast = { el: HTMLElement; timer: number | null };

const active: Toast[] = [];

function region(): HTMLElement {
  let el = document.getElementById('toast-region');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-region';
    document.body.appendChild(el);
  }
  return el;
}

function dismiss(t: Toast): void {
  if (t.timer !== null) window.clearTimeout(t.timer);
  t.el.remove();
  const i = active.indexOf(t);
  if (i >= 0) active.splice(i, 1);
}

export type ToastAction = { label: string; testid?: string; onClick: () => void };

export function toast(kind: ToastKind, message: string, actions?: ToastAction[]): void {
  const host = region();
  host.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
  while (active.length >= MAX_TOASTS) dismiss(active[0]!);
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = message;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toast-close';
  btn.setAttribute('aria-label', tr('toast.close'));
  setIcon(btn, 'x', 14);
  const entry: Toast = { el, timer: null };
  btn.addEventListener('click', () => dismiss(entry));
  el.appendChild(text);
  // lw-chg-025 AC-5: actionable toasts (Retry / Discard / Switch-layer).
  if (actions) {
    for (const action of actions) {
      const abtn = document.createElement('button');
      abtn.type = 'button';
      abtn.className = 'toast-action';
      abtn.textContent = action.label;
      if (action.testid) abtn.dataset.testid = action.testid;
      abtn.addEventListener('click', () => {
        dismiss(entry);
        action.onClick();
      });
      el.appendChild(abtn);
    }
  }
  el.appendChild(btn);
  host.appendChild(el);
  active.push(entry);
  if (kind !== 'error') {
    entry.timer = window.setTimeout(() => dismiss(entry), AUTO_CLOSE_MS);
  }
}

export const toastApi = {
  info: (message: string): void => toast('info', message),
  success: (message: string): void => toast('success', message),
  error: (message: string): void => toast('error', message),
  errorWithActions: (message: string, actions: ToastAction[]): void => toast('error', message, actions),
};

/** Test helper: remove all toasts. */
export function clearToasts(): void {
  while (active.length > 0) dismiss(active[0]!);
}
