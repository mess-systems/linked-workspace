// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Loader for the demo pages served by the Worker (Open Question 8: language
 * chosen by Accept-Language, English as the fallback; the Figma frames are the
 * English variant). The en/ru/zh-CN catalogs live as localisation files under
 * deploy/cloudflare/i18n/<lang>/strings.json (the language.allowPaths glob
 * for i18n directories in pipeline/forbidden.json covers them), so no
 * non-English text sits in a source file.
 */
import en from '../../i18n/en/strings.json';
import ru from '../../i18n/ru/strings.json';
import zhCN from '../../i18n/zh-CN/strings.json';

export type WorkerLang = 'en' | 'ru' | 'zh-CN';

export const WORKER_LANGS: WorkerLang[] = ['en', 'ru', 'zh-CN'];

export const workerCatalogs: Record<WorkerLang, Record<string, string>> = {
  en: en as Record<string, string>,
  ru: ru as Record<string, string>,
  'zh-CN': zhCN as Record<string, string>,
};

export function pickLang(acceptLanguage: string | null): WorkerLang {
  if (!acceptLanguage) return 'en';
  const tags = acceptLanguage
    .split(',')
    .map((part) => part.trim().split(';')[0]!.trim().toLowerCase())
    .filter(Boolean);
  for (const tag of tags) {
    if (tag === 'en' || tag.startsWith('en-')) return 'en';
    if (tag === 'ru' || tag.startsWith('ru-')) return 'ru';
    if (tag === 'zh' || tag.startsWith('zh-')) return 'zh-CN';
  }
  return 'en';
}

export function wt(catalog: Record<string, string>, key: string, vars?: Record<string, string | number>): string {
  let s = catalog[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  }
  return s;
}
