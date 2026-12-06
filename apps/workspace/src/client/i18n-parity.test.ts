// SPDX-License-Identifier: AGPL-3.0-only
// L-12: catalog parity — identical key sets in en/ru/zh-CN, non-empty values,
// matching {placeholders}, and ru/zh-CN values that actually differ from en
// unless the en value is a brand/tech term (no Latin lowercase word >= 3).
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCH_ELEMENT_SEMANTICS, ARCH_RELATION_TYPES } from '@linked-workspace/arch-core';

const here = dirname(fileURLToPath(import.meta.url));
const i18nDir = join(here, '../../public/i18n');

async function load(loc: string): Promise<Record<string, string>> {
  return JSON.parse(await readFile(join(i18nDir, loc, 'strings.json'), 'utf8'));
}

/** en value is allowed to equal ru/zh when it is a brand/tech term. */
function isBrandish(en: string): boolean {
  return !/[a-z]{3,}/.test(en);
}

/** Keys whose value is intentionally identical in all locales (brand, tech, placeholders). */
const ALLOW_SAME = new Set([
  'app.title', 'brand.title', 'toast.error.generic', 'settings.baseUrl', 'export.mermaid', 'export.markdown', 'edge.labelPlaceholder', 'settings.baseUrlPh', 'settings.modelPh',
  'demo.footer.licence', // licence identifier, not translated
]);

describe('L-12 i18n parity', () => {
  it('key sets are identical across en/ru/zh-CN', async () => {
    const en = await load('en');
    const ru = await load('ru');
    const zh = await load('zh-CN');
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
  });

  it('no empty values; placeholders match across locales', async () => {
    const en = await load('en');
    const ru = await load('ru');
    const zh = await load('zh-CN');
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(en)) {
      for (const v of [en[k]!, ru[k]!, zh[k]!]) expect(v.trim().length, k).toBeGreaterThan(0);
      expect(ph(ru[k]!), `placeholders ru ${k}`).toEqual(ph(en[k]!));
      expect(ph(zh[k]!), `placeholders zh ${k}`).toEqual(ph(en[k]!));
    }
  });

  it('ru and zh-CN values differ from en unless en is brandish', async () => {
    const en = await load('en');
    const ru = await load('ru');
    const zh = await load('zh-CN');
    const offenders: string[] = [];
    for (const k of Object.keys(en)) {
      if (isBrandish(en[k]!) || ALLOW_SAME.has(k)) continue;
      if (ru[k] === en[k]) offenders.push(`ru:${k}`);
      if (zh[k] === en[k]) offenders.push(`zh:${k}`);
    }
    expect(offenders, `untranslated keys: ${offenders.join(', ')}`).toEqual([]);
  });

  it('every element and relation type has type.<ID>/relation.<ID> in all locales', async () => {
    const en = await load('en');
    const ru = await load('ru');
    const zh = await load('zh-CN');
    for (const t of Object.keys(ARCH_ELEMENT_SEMANTICS)) {
      for (const cat of [en, ru, zh]) expect(cat[`type.${t}`], `type.${t}`).toBeTruthy();
    }
    for (const t of Object.keys(ARCH_RELATION_TYPES)) {
      for (const cat of [en, ru, zh]) expect(cat[`relation.${t}`], `relation.${t}`).toBeTruthy();
    }
  });

  it('each locale uses its own script: no CJK in ru, no Cyrillic in zh-CN, neither in en', async () => {
    const cjk = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;
    const cyrillic = /[\u0400-\u04ff]/;
    const en = await load('en');
    const ru = await load('ru');
    const zh = await load('zh-CN');
    expect(Object.entries(ru).filter(([, v]) => cjk.test(v)).map(([k]) => k)).toEqual([]);
    expect(Object.entries(zh).filter(([, v]) => cyrillic.test(v)).map(([k]) => k)).toEqual([]);
    expect(Object.entries(en).filter(([, v]) => cjk.test(v) || cyrillic.test(v)).map(([k]) => k)).toEqual([]);
  });
});
