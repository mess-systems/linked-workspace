// SPDX-License-Identifier: AGPL-3.0-only
/** Generic text-input and confirmation modals (pure DOM, callback-driven). */

export function openTextModal(opts: {
  title: string;
  initial?: string;
  hint?: string;
  onConfirm: (value: string) => void;
}): void {
  const overlay = document.getElementById('text-modal');
  if (!overlay) return;
  const titleEl = document.getElementById('text-modal-title');
  const hintEl = document.getElementById('text-modal-hint');
  const input = document.getElementById('text-modal-input') as HTMLInputElement;
  const confirmBtn = document.getElementById('text-modal-confirm');
  const cancelBtn = document.getElementById('text-modal-cancel');
  if (titleEl) titleEl.textContent = opts.title;
  if (hintEl) {
    if (opts.hint) {
      hintEl.textContent = opts.hint;
      hintEl.style.display = 'block';
    } else {
      hintEl.style.display = 'none';
    }
  }
  input.value = opts.initial ?? '';
  overlay.style.display = 'flex';
  setTimeout(() => input.focus(), 0);

  function close(): void {
    overlay!.style.display = 'none';
    confirmBtn?.removeEventListener('click', onConfirm);
    cancelBtn?.removeEventListener('click', onCancel);
    input.removeEventListener('keydown', onKey);
  }
  function onConfirm(): void {
    const value = input.value.trim();
    if (value.length === 0) return;
    close();
    opts.onConfirm(value);
  }
  function onCancel(): void {
    close();
  }
  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') onConfirm();
    else if (e.key === 'Escape') onCancel();
  }
  confirmBtn?.addEventListener('click', onConfirm);
  cancelBtn?.addEventListener('click', onCancel);
  input.addEventListener('keydown', onKey);
}

export function openConfirmModal(opts: {
  title: string;
  body: string;
  onConfirm: () => void;
}): void {
  const overlay = document.getElementById('confirm-modal');
  if (!overlay) return;
  const titleEl = document.getElementById('confirm-modal-title');
  const bodyEl = document.getElementById('confirm-modal-body');
  const confirmBtn = document.getElementById('confirm-modal-confirm');
  const cancelBtn = document.getElementById('confirm-modal-cancel');
  if (titleEl) titleEl.textContent = opts.title;
  if (bodyEl) bodyEl.textContent = opts.body;
  overlay.style.display = 'flex';
  function close(): void {
    overlay!.style.display = 'none';
    confirmBtn?.removeEventListener('click', onOk);
    cancelBtn?.removeEventListener('click', onCancel);
  }
  function onOk(): void {
    close();
    opts.onConfirm();
  }
  function onCancel(): void {
    close();
  }
  confirmBtn?.addEventListener('click', onOk);
  cancelBtn?.addEventListener('click', onCancel);
}
