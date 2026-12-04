// SPDX-License-Identifier: AGPL-3.0-only
// L-12 guard: every visible text node / title / placeholder / aria-label in
// index.html must carry a data-i18n* attribute or be on the allowlist
// (icons, symbols, key hints, brand marks).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const rawHtml = readFileSync(join(here, '../../../public/index.html'), 'utf8');
// Strip comments and the <head> — only body markup is user-facing.
const html = rawHtml.replace(/<!--[\s\S]*?-->/g, '').replace(/<head>[\s\S]*?<\/head>/i, '').replace(/<svg[\s\S]*?<\/svg>/g, '');

const TEXT_ALLOWLIST = new Set([
  'Esc', // keyboard key name (B-08 popup header)
  '⋯', '▾', '?', '⚙', '×', '«', '»', '+', '↻', '⬚', '⇪', '⧉', '✎', '👁', '▤', '●',
  'mess.systems', 'linked-workspace',
]);
const ATTR_ALLOWLIST = new Set(['Ctrl+E', 'Ctrl+K', 'Ctrl+S', 'Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+G', 'Ctrl+D', 'Ctrl+B']);
const SYMBOL_RE = /^[⋯▾?⚙×«»+↻⬚⇪⧉✎👁▤●&\u2212&\u00d7➤⇢↶↷⤢⋮⋮⋯\/]$/;
/** Text/attrs set by JS at runtime (localized in code via tr()). */
const JS_OWNED_IDS = new Set([
  'save-label', 'page-title', 'collab-label', 'collab-role', 'collab-mode', 'agent-model-label',
  'badge', 'draft-banner-text', 'layer-label', 'zoom-label', 'time-layer-hint', 'workspace-name',
  'btn-display-name', 'collab-status',
]);
/** Tech tokens that stay as-is: language names, node kinds, edge flows, sizes. */
const TECH_TOKENS = new Set(['EN', 'RU', '中文', 'auto', 'rect', 'cylinder', 'hexagon', 'document', 'user', 'user_avatar', 'pipe', 'shape', 'Aa', 'S', 'M', 'L', 'read', 'write', 'control', 'data', 'async', 'feedback', 'flow auto', '100%', '|', '/', '0 nodes · 0 edges', '{}']);

type El = { tag: string; attrs: Record<string, string>; id: string; children: El[]; text: string };

const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source']);

/** Minimal stack-based parser: assigns each text node to its direct parent. */
function parse(src: string): El[] {
  const roots: El[] = [];
  const stack: El[] = [];
  const re = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[a-zA-Z0-9-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[4] !== undefined) {
      const text = m[4].trim();
      if (text && stack.length > 0) stack[stack.length - 1]!.text += (stack[stack.length - 1]!.text ? ' ' : '') + text;
      continue;
    }
    const tag = m[1]!.toLowerCase();
    if (m[0].startsWith('</')) {
      while (stack.length > 0) {
        const top = stack.pop()!;
        if (top.tag === tag) break;
      }
      continue;
    }
    const attrs: Record<string, string> = {};
    const attrRe = /([a-zA-Z0-9-]+)(?:="([^"]*)")?/g;
    let a: RegExpExecArray | null;
    while ((a = attrRe.exec(m[2] ?? ''))) attrs[a[1]!] = a[2] ?? '';
    const el: El = { tag, attrs, id: attrs['id'] ?? '', children: [], text: '' };
    if (stack.length > 0) stack[stack.length - 1]!.children.push(el);
    else roots.push(el);
    if (!VOID.has(tag) && m[3] !== '/') stack.push(el);
  }
  return roots;
}

/** Subtrees rendered dynamically by JS — their content is localized in code. */
const DYNAMIC_IDS = new Set([
  'node-type-dropdown', 'models-menu', 'view-select', 'library-list', 'nav-models', 'nav-pages',
  'shortcuts-body', 'history-list', 'agent-log', 'agent-suggest', 'command-palette', 'toast-region',
  'layer-menu', 'display-menu', 'theme-menu', 'export-menu', 'view-menu', 'context-menu',
  'sel-color-palette', 'color-palette',
]);

function* walk(el: El): Generator<El> {
  yield el;
  for (const c of el.children) yield* walk(c);
}

describe('L-12 index.html i18n guard', () => {
  it('every static text node and user-facing attribute has data-i18n* or is allowlisted', () => {
    const problems: string[] = [];
    for (const root of parse(html)) {
      for (const el of walk(root)) {
        if (DYNAMIC_IDS.has(el.id)) continue;
        const hasI18n = Object.keys(el.attrs).some((a) => a.startsWith('data-i18n'));
        const label = `${el.tag}${el.id ? `#${el.id}` : ''}${el.attrs['class'] ? `.${el.attrs['class'].split(' ')[0]}` : ''}`;
        if (JS_OWNED_IDS.has(el.id)) continue;
        if (el.text.length > 0 && !hasI18n && !TEXT_ALLOWLIST.has(el.text) && !TECH_TOKENS.has(el.text) && el.tag !== 'kbd' && el.tag !== 'code' && el.tag !== 'script' && el.tag !== 'style') {
          problems.push(`text <${label}> "${el.text.slice(0, 70)}"`);
        }
        for (const attr of ['title', 'placeholder', 'aria-label'] as const) {
          const v = el.attrs[attr];
          if (v && v.length > 0 && !hasI18n && !ATTR_ALLOWLIST.has(v) && !SYMBOL_RE.test(v)) {
            problems.push(`${attr} <${label}> "${v.slice(0, 70)}"`);
          }
        }
      }
    }
    expect(problems, `\n${problems.join('\n')}`).toEqual([]);
  });
});
