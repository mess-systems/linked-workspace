// SPDX-License-Identifier: AGPL-3.0-only
/**
 * App dialogs (L-02): confirmDialog on #confirm-modal, promptDialog on
 * #text-modal. Promise-based, focus trap, Esc cancels, Enter confirms,
 * focus returns to the invoking element. All text via i18n keys.
 */
import { tr } from '../i18n.js';

/**
 * Strip stack traces and internal identifiers; keep a human phrase.
 * B-05: errors with a stable `code` (server responses, arch-core validation)
 * map to a localized i18n phrase; HTTP status and zod-shaped messages get
 * generic localized phrases, so no internal paths/field names leak into UI.
 */
const ERROR_CODE_KEYS: Record<string, string> = {
  invalid_arch_project: 'error.invalidArchProject',
  invalid_json: 'error.invalidJson',
  VALIDATION_FAILED: 'error.validation',
  validation: 'error.validation',
  MODEL_NOT_FOUND: 'error.notFound',
  NOT_FOUND: 'error.notFound',
  PROPOSAL_NOT_FOUND: 'error.notFound',
  DUPLICATE_NAME: 'error.duplicateName',
  FORBIDDEN: 'error.forbidden',
  TOO_LARGE: 'error.tooLarge',
  INTERNAL: 'error.server',
};

export function humanizeError(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && ERROR_CODE_KEYS[code]) return tr(ERROR_CODE_KEYS[code]!);
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 404) return tr('error.notFound');
  if (status === 401 || status === 403) return tr('error.forbidden');
  if (typeof status === 'number' && status >= 500) return tr('error.server');
  const raw = err instanceof Error ? err.message : String(err);
  const firstLine = raw.split('\n').find((l) => !/^\s*at\s/.test(l) && l.trim().length > 0) ?? raw;
  const line = firstLine.trim();
  if (/invalid arch project/i.test(line)) return tr('error.invalidArchProject');
  if (/invalid json/i.test(line)) return tr('error.invalidJson');
  if (/\bExpected \w+, received\b|:\s*Required\b/i.test(line)) return tr('error.validation');
  if (err instanceof TypeError) return tr('error.network');
  return line;
}

export type ConfirmOptions = {
  titleKey: string;
  bodyKey: string;
  vars?: Record<string, string | number>;
  confirmKey?: string;
  cancelKey?: string;
  danger?: boolean;
};

function focusable(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])'),
  ).filter((el) => !el.hasAttribute('disabled'));
}

function trapFocus(overlay: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== 'Tab') return;
  const items = focusable(overlay);
  if (items.length === 0) return;
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const activeEl = document.activeElement as HTMLElement | null;
  if (e.shiftKey && (activeEl === first || !overlay.contains(activeEl))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (activeEl === last || !overlay.contains(activeEl))) {
    e.preventDefault();
    first.focus();
  }
}

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const overlay = document.getElementById('confirm-modal');
    if (!overlay) {
      resolve(false);
      return;
    }
    const titleEl = document.getElementById('confirm-modal-title');
    const bodyEl = document.getElementById('confirm-modal-body');
    const confirmBtn = document.getElementById('confirm-modal-confirm') as HTMLButtonElement | null;
    const cancelBtn = document.getElementById('confirm-modal-cancel') as HTMLButtonElement | null;
    if (titleEl) titleEl.textContent = tr(opts.titleKey, opts.vars ?? {});
    if (bodyEl) bodyEl.textContent = tr(opts.bodyKey, opts.vars ?? {});
    if (confirmBtn) {
      confirmBtn.textContent = tr(opts.confirmKey ?? 'dialog.confirm', opts.vars ?? {});
      confirmBtn.classList.toggle('btn-danger', opts.danger !== false);
    }
    if (cancelBtn) cancelBtn.textContent = tr(opts.cancelKey ?? 'dialog.cancel', opts.vars ?? {});

    const invoker = document.activeElement as HTMLElement | null;
    let done = false;
    const finish = (value: boolean): void => {
      if (done) return;
      done = true;
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- finish, the handlers and the listeners reference each other; all exist before an event can fire
      document.removeEventListener('keydown', onKey, true);
      overlay.classList.remove('open');
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- finish, the handlers and the listeners reference each other; all exist before an event can fire
      confirmBtn?.removeEventListener('click', onConfirm);
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- finish, the handlers and the listeners reference each other; all exist before an event can fire
      cancelBtn?.removeEventListener('click', onCancel);
      invoker?.focus?.();
      resolve(value);
    };
    const onConfirm = (): void => finish(true);
    const onCancel = (): void => finish(false);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        finish(true);
      } else {
        trapFocus(overlay, e);
      }
    };
    confirmBtn?.addEventListener('click', onConfirm);
    cancelBtn?.addEventListener('click', onCancel);
    document.addEventListener('keydown', onKey, true);
    overlay.classList.add('open');
    (confirmBtn ?? cancelBtn ?? overlay).focus?.();
    if (confirmBtn) confirmBtn.focus();
  });
}

export function promptDialog(opts: {
  titleKey: string;
  hintKey?: string;
  initial?: string;
  confirmKey?: string;
  cancelKey?: string;
  vars?: Record<string, string | number>;
}): Promise<string | null> {
  return new Promise((resolve) => {
    const overlay = document.getElementById('text-modal');
    if (!overlay) {
      resolve(null);
      return;
    }
    const titleEl = document.getElementById('text-modal-title');
    const hintEl = document.getElementById('text-modal-hint');
    const input = document.getElementById('text-modal-input') as HTMLInputElement | null;
    const confirmBtn = document.getElementById('text-modal-confirm') as HTMLButtonElement | null;
    const cancelBtn = document.getElementById('text-modal-cancel') as HTMLButtonElement | null;
    if (titleEl) titleEl.textContent = tr(opts.titleKey, opts.vars ?? {});
    if (hintEl) {
      const hint = opts.hintKey ? tr(opts.hintKey, opts.vars ?? {}) : '';
      hintEl.textContent = hint;
      hintEl.hidden = hint.length === 0;
    }
    if (input) input.value = opts.initial ?? '';
    if (confirmBtn) confirmBtn.textContent = tr(opts.confirmKey ?? 'dialog.confirm', opts.vars ?? {});
    if (cancelBtn) cancelBtn.textContent = tr(opts.cancelKey ?? 'dialog.cancel', opts.vars ?? {});

    const invoker = document.activeElement as HTMLElement | null;
    let done = false;
    const finish = (value: string | null): void => {
      if (done) return;
      done = true;
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- finish, the handlers and the listeners reference each other; all exist before an event can fire
      document.removeEventListener('keydown', onKey, true);
      overlay.classList.remove('open');
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- finish, the handlers and the listeners reference each other; all exist before an event can fire
      confirmBtn?.removeEventListener('click', onConfirm);
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- finish, the handlers and the listeners reference each other; all exist before an event can fire
      cancelBtn?.removeEventListener('click', onCancel);
      // eslint-disable-next-line @typescript-eslint/no-use-before-define -- finish, the handlers and the listeners reference each other; all exist before an event can fire
      input?.removeEventListener('keydown', onInputKey);
      invoker?.focus?.();
      resolve(value);
    };
    const onConfirm = (): void => {
      const v = input?.value.trim() ?? '';
      finish(v.length > 0 ? v : null);
    };
    const onCancel = (): void => finish(null);
    const onInputKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onConfirm();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      } else {
        trapFocus(overlay, e);
      }
    };
    confirmBtn?.addEventListener('click', onConfirm);
    cancelBtn?.addEventListener('click', onCancel);
    input?.addEventListener('keydown', onInputKey);
    document.addEventListener('keydown', onKey, true);
    overlay.classList.add('open');
    input?.focus();
  });
}
