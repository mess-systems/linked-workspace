// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-I18N-001 unit tests for the i18n module with mocked localStorage/fetch
// (vitest runs in node environment, no DOM).
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const i18nDir = join(here, '../../public/i18n');

// Minimal localStorage mock.
const store = new Map<string, string>();
const localStorageMock = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  clear: () => store.clear(),
};

describe('LW-FR-I18N-001 locale catalogs on disk', () => {
  it('all three catalogs exist and contain the same keys', async () => {
    const en = JSON.parse(await readFile(join(i18nDir, 'en/strings.json'), 'utf8')) as Record<string, string>;
    const ru = JSON.parse(await readFile(join(i18nDir, 'ru/strings.json'), 'utf8')) as Record<string, string>;
    const zh = JSON.parse(await readFile(join(i18nDir, 'zh-CN/strings.json'), 'utf8')) as Record<string, string>;
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
    for (const v of Object.values(en)) expect(v.trim().length).toBeGreaterThan(0);
  });
});

describe('LW-FR-I18N-001 i18n module logic (mocked globals)', () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', localStorageMock);
    vi.stubGlobal('navigator', { language: 'en-US' });
  });

  it('currentLang defaults to en and reads saved choice', async () => {
    vi.stubGlobal('document', { documentElement: {} });
    const { currentLang, LANGS, t } = await import('./i18n.js');
    expect(LANGS).toEqual(['en', 'ru', 'zh-CN']);
    expect(currentLang()).toBe('en');
    localStorageMock.setItem('linked-workspace.lang', 'ru');
    expect(currentLang()).toBe('ru');
    expect(t({ a: 'A' }, 'a')).toBe('A');
    expect(t({}, 'missing')).toBe('missing');
  });
});
