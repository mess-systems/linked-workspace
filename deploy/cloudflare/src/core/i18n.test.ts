// SPDX-License-Identifier: AGPL-3.0-only
// Worker page catalogs: key parity across en/ru/zh-CN and script rules
// (ru Cyrillic no CJK, zh-CN no Cyrillic, en neither) — Open Question 8.
import { describe, expect, it } from 'vitest';
import { pickLang, workerCatalogs, WORKER_LANGS, wt } from './i18n.js';

describe('worker demo page i18n', () => {
  it('key sets are identical across en, ru and zh-CN', () => {
    const en = Object.keys(workerCatalogs.en).sort();
    for (const lang of WORKER_LANGS) {
      expect(Object.keys(workerCatalogs[lang]).sort()).toEqual(en);
    }
  });

  it('no empty values; {placeholders} match across locales', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(workerCatalogs.en)) {
      for (const lang of WORKER_LANGS) {
        const v = workerCatalogs[lang][key]!;
        expect(v.trim().length, `${lang}:${key}`).toBeGreaterThan(0);
        expect(ph(v), `${lang}:${key}`).toEqual(ph(workerCatalogs.en[key]!));
      }
    }
  });

  it('each locale uses its own script: no CJK in ru, no Cyrillic in zh-CN, neither in en', () => {
    const cjk = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;
    const cyrillic = /[\u0400-\u04ff]/;
    expect(Object.values(workerCatalogs.ru).filter((v) => cjk.test(v))).toEqual([]);
    expect(Object.values(workerCatalogs['zh-CN']).filter((v) => cyrillic.test(v))).toEqual([]);
    expect(Object.values(workerCatalogs.en).filter((v) => cjk.test(v) || cyrillic.test(v))).toEqual([]);
  });

  it('pickLang follows Accept-Language with English fallback', () => {
    expect(pickLang(null)).toBe('en');
    expect(pickLang('ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru');
    expect(pickLang('zh-CN,zh;q=0.9')).toBe('zh-CN');
    expect(pickLang('zh-TW')).toBe('zh-CN');
    expect(pickLang('en-US,en;q=0.9')).toBe('en');
    expect(pickLang('fr-FR,de;q=0.8')).toBe('en');
  });

  it('wt interpolates variables and falls back to the key', () => {
    expect(wt(workerCatalogs.en, 'demo.status.full.hint', { minutes: 5 })).toBe('Try again in about 5 minutes');
    expect(wt(workerCatalogs.en, 'no.such.key')).toBe('no.such.key');
  });
});
