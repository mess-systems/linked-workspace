// SPDX-License-Identifier: AGPL-3.0-only
/**
 * UI i18n (LW-FR-I18N-001): locale catalogs EN / RU / zh-CN under /i18n/<lang>/strings.json.
 * Choice is stored in localStorage and applied without a rebuild. Model text
 * (element names, page bodies) is never translated (LW-FR-I18N-002/003).
 */
export const LANGS = ['en', 'ru', 'zh-CN'] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_STORAGE_KEY = 'linked-workspace.lang';

const catalogs = new Map<Lang, Record<string, string>>();

export function currentLang(): Lang {
  const saved = localStorage.getItem(LANG_STORAGE_KEY);
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  const nav = navigator.language?.slice(0, 2).toLowerCase();
  if (nav === 'ru') return 'ru';
  if (nav === 'zh') return 'zh-CN';
  return 'en';
}

export async function loadCatalog(lang: Lang): Promise<Record<string, string>> {
  const cached = catalogs.get(lang);
  if (cached) return cached;
  const res = await fetch(`/i18n/${lang}/strings.json`);
  const data = (await res.json()) as Record<string, string>;
  catalogs.set(lang, data);
  return data;
}

export function t(catalog: Record<string, string>, key: string): string {
  return catalog[key] ?? key;
}

/**
 * Translate a key using the cached catalog for the current language and
 * interpolate `{var}` placeholders. Safe outside the browser (falls back to
 * the key itself) so pure logic can be unit-tested in node.
 */
export function tr(key: string, vars: Record<string, string | number> = {}): string {
  let template = key;
  try {
    const catalog = catalogs.get(currentLang());
    if (catalog && catalog[key]) template = catalog[key];
  } catch {
    /* no localStorage / navigator — keep the key */
  }
  return template.replace(/\{(\w+)\}/g, (_m, k: string) => String(vars[k] ?? `{${k}}`));
}

/**
 * Plural-aware translation: picks `<key>.<form>` where form comes from
 * Intl.PluralRules for the current language (one/few/many/other), falling
 * back to `<key>.other` and then to the base key. Same fallback discipline
 * as tr(): safe outside the browser.
 */
export function trPlural(key: string, count: number, vars: Record<string, string | number> = {}): string {
  const all = { ...vars, count };
  try {
    const form = new Intl.PluralRules(currentLang()).select(count);
    const v = tr(`${key}.${form}`, all);
    if (v !== `${key}.${form}`) return v;
  } catch {
    /* no Intl/localStorage — try the fallbacks below */
  }
  const other = tr(`${key}.other`, all);
  if (other !== `${key}.other`) return other;
  return tr(key, all);
}

/** Apply catalog to all [data-i18n] elements; missing key keeps the key itself. */
export function applyCatalog(catalog: Record<string, string>): void {
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(catalog, key);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) el.placeholder = t(catalog, key);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.title = t(catalog, key);
  });
  // L-12: aria-label localization.
  document.querySelectorAll<HTMLElement>('[data-i18n-aria-label]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria-label');
    if (key) el.setAttribute('aria-label', t(catalog, key));
  });
}

export async function setLang(lang: Lang): Promise<void> {
  localStorage.setItem(LANG_STORAGE_KEY, lang);
  const catalog = await loadCatalog(lang);
  applyCatalog(catalog);
  document.documentElement.lang = lang;
  document.dispatchEvent(new CustomEvent('linked-workspace:lang-changed', { detail: { lang } }));
}

/** Wire the language switcher (select[data-lang-choice]). */
export async function initI18n(): Promise<void> {
  const lang = currentLang();
  const catalog = await loadCatalog(lang);
  applyCatalog(catalog);
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLSelectElement>('[data-lang-choice]').forEach((sel) => {
    sel.value = lang;
    sel.addEventListener('change', () => {
      void setLang(sel.value as Lang);
    });
  });
  // L-12: let late-registered listeners re-render strings that were set from
  // tr() before the initial catalog finished loading.
  document.dispatchEvent(new CustomEvent('linked-workspace:lang-changed', { detail: { lang } }));
}
