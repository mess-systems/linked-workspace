// SPDX-License-Identifier: AGPL-3.0-only
// LW-FR-I18N-001: all three locale catalogs contain the same keys.
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const i18nDir = join(here, '../../public/i18n');

async function loadCatalog(lang: string): Promise<Record<string, string>> {
  const raw = await readFile(join(i18nDir, lang, 'strings.json'), 'utf8');
  return JSON.parse(raw) as Record<string, string>;
}

describe('LW-FR-I18N-001 locale catalogs', () => {
  it('EN, RU and zh-CN contain the same keys', async () => {
    const en = await loadCatalog('en');
    const ru = await loadCatalog('ru');
    const zh = await loadCatalog('zh-CN');
    const enKeys = Object.keys(en).sort();
    const ruKeys = Object.keys(ru).sort();
    const zhKeys = Object.keys(zh).sort();
    expect(ruKeys).toEqual(enKeys);
    expect(zhKeys).toEqual(enKeys);
  });

  it('no empty values in any catalog', async () => {
    for (const lang of ['en', 'ru', 'zh-CN']) {
      const catalog = await loadCatalog(lang);
      for (const [k, v] of Object.entries(catalog)) {
        expect(v.trim().length, `${lang}:${k} is empty`).toBeGreaterThan(0);
      }
    }
  });
});
