// SPDX-License-Identifier: AGPL-3.0-only
import { syncCanvasThemeFromDocument } from '../../../../packages/arch-render/src/editor/theme.js';

export const THEME_STORAGE_KEY = 'linked-workspace.theme';
export type ThemeChoice = 'system' | 'light' | 'dark';

export function readThemeChoice(): ThemeChoice {
  try {
    const v = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    /* private mode */
  }
  return 'system';
}

export function applyThemeChoice(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'system') {
    root.removeAttribute('data-theme');
    try {
      globalThis.localStorage?.removeItem(THEME_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  } else {
    root.setAttribute('data-theme', choice);
    try {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, choice);
    } catch {
      /* ignore */
    }
  }
  syncCanvasThemeFromDocument();
  document.dispatchEvent(new CustomEvent('linked-workspace:theme-changed', { detail: { choice } }));
}

export function syncThemeSwitcherButtons(): void {
  const choice = readThemeChoice();
  document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]').forEach((btn) => {
    const v = btn.getAttribute('data-theme-choice') as ThemeChoice | null;
    btn.setAttribute('aria-pressed', v === choice ? 'true' : 'false');
  });
}

/** Wire the header theme switcher and keep the canvas palette in sync. */
export function initThemeControls(): void {
  syncCanvasThemeFromDocument();
  syncThemeSwitcherButtons();
  document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const choice = (btn.getAttribute('data-theme-choice') || 'system') as ThemeChoice;
      applyThemeChoice(choice);
      syncThemeSwitcherButtons();
    });
  });
  const mq = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener?.('change', () => {
    if (readThemeChoice() === 'system') {
      syncCanvasThemeFromDocument();
      document.dispatchEvent(
        new CustomEvent('linked-workspace:theme-changed', { detail: { choice: 'system' } }),
      );
    }
  });
}
