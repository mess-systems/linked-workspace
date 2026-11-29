// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyThemeChoice,
  readThemeChoice,
} from './theme.js';

function installDomShim() {
  const attrs = new Map<string, string>();
  const store = new Map<string, string>();
  (globalThis as any).document = {
    documentElement: {
      setAttribute(k: string, v: string) {
        attrs.set(k, v);
      },
      getAttribute(k: string) {
        return attrs.has(k) ? attrs.get(k)! : null;
      },
      removeAttribute(k: string) {
        attrs.delete(k);
      },
      hasAttribute(k: string) {
        return attrs.has(k);
      },
    },
    dispatchEvent() {
      return true;
    },
    querySelectorAll() {
      return [];
    },
  };
  (globalThis as any).localStorage = {
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
    removeItem(k: string) {
      store.delete(k);
    },
  };
  (globalThis as any).getComputedStyle = () => ({
    getPropertyValue() {
      return '';
    },
  });
  return { attrs, store };
}

describe('theme switcher', () => {
  let shim: ReturnType<typeof installDomShim>;

  beforeEach(() => {
    shim = installDomShim();
  });

  afterEach(() => {
    shim.attrs.clear();
    shim.store.clear();
  });

  it('sets data-theme=light and writes localStorage', () => {
    applyThemeChoice('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(readThemeChoice()).toBe('light');
  });

  it('sets data-theme=dark and writes localStorage', () => {
    applyThemeChoice('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(readThemeChoice()).toBe('dark');
  });

  it('removes data-theme for system and clears localStorage', () => {
    applyThemeChoice('dark');
    applyThemeChoice('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(readThemeChoice()).toBe('system');
  });
});
