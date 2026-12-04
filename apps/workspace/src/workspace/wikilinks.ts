// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Wiki link helpers for architecture pages.
 *
 * - `[[Page Name]]` or `[[slug/path]]` → page link
 * - `[[el:element-id]]` → element reference
 * - `![[model-id:view-id]]` → embed diagram view
 */

export type WikiToken =
  | { kind: 'text'; text: string }
  | { kind: 'page'; slug: string; label: string }
  | { kind: 'element'; elementId: string; label: string }
  | { kind: 'embed'; modelId: string; viewId: string };

const WIKI_RE = /(!)?\[\[([^\]]+)\]\]/g;

// Code fences and inline code spans are masked before tokenizing so that
// `[[...]]` inside them stays literal text (A3).
const CODE_FENCE_RE = /```[\s\S]*?(?:```|$)/g;
const CODE_SPAN_RE = /`[^`\n]*`/g;
const PLACEHOLDER_RE = /\u0000(\d+)\u0000/g;

export function slugifyPageRef(ref: string): string {
  return ref
    .trim()
    .replace(/\.md$/i, '')
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9._/-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function parseWikiTokens(markdown: string): WikiToken[] {
  const masked: string[] = [];
  const mask = (m: string): string => `\u0000${masked.push(m) - 1}\u0000`;
  const work = markdown.replace(CODE_FENCE_RE, mask).replace(CODE_SPAN_RE, mask);
  const unmask = (s: string): string =>
    s.replace(PLACEHOLDER_RE, (_m, i: string) => masked[Number(i)] ?? '');
  const tokens: WikiToken[] = [];
  let last = 0;
  WIKI_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = WIKI_RE.exec(work)) !== null) {
    if (m.index > last) {
      tokens.push({ kind: 'text', text: unmask(work.slice(last, m.index)) });
    }
    const embed = m[1] === '!';
    const inner = (m[2] ?? '').trim();
    if (embed) {
      const colon = inner.indexOf(':');
      if (colon > 0) {
        tokens.push({
          kind: 'embed',
          modelId: inner.slice(0, colon).trim(),
          viewId: inner.slice(colon + 1).trim() || 'default',
        });
      } else {
        tokens.push({ kind: 'text', text: m[0]! });
      }
    } else if (inner.toLowerCase().startsWith('el:')) {
      const elementId = inner.slice(3).trim();
      tokens.push({ kind: 'element', elementId, label: elementId });
    } else {
      const pipe = inner.indexOf('|');
      const target = pipe >= 0 ? inner.slice(0, pipe).trim() : inner;
      const label = pipe >= 0 ? inner.slice(pipe + 1).trim() : target;
      tokens.push({ kind: 'page', slug: slugifyPageRef(target), label });
    }
    last = m.index + m[0]!.length;
  }
  if (last < work.length) {
    tokens.push({ kind: 'text', text: unmask(work.slice(last)) });
  }
  return tokens;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Lightweight markdown → HTML with wiki tokens expanded (no external MD engine). */
export function renderPagePreviewHtml(markdown: string): string {
  const tokens = parseWikiTokens(markdown);
  let raw = '';
  for (const t of tokens) {
    if (t.kind === 'text') {
      raw += t.text;
    } else if (t.kind === 'page') {
      raw += `[${t.label}](#page/${t.slug})`;
    } else if (t.kind === 'element') {
      raw += `[⟨${t.label}⟩](#el/${encodeURIComponent(t.elementId)})`;
    } else if (t.kind === 'embed') {
      raw += `\n\n<div class="wiki-embed" data-model="${escapeHtml(t.modelId)}" data-view="${escapeHtml(t.viewId)}"><button type="button" class="wiki-embed-open" data-model="${escapeHtml(t.modelId)}" data-view="${escapeHtml(t.viewId)}">Open diagram ${escapeHtml(t.modelId)}:${escapeHtml(t.viewId)}</button></div>\n\n`;
    }
  }

  // Very small markdown subset: headings, paragraphs, code fences, inline code, links.
  const lines = raw.split('\n');
  const html: string[] = [];
  let inCode = false;
  let para: string[] = [];

  const flushPara = () => {
    if (para.length === 0) return;
    const text = para.join(' ');
    html.push(`<p>${inlineFormat(text)}</p>`);
    para = [];
  };

  for (const line of lines) {
    if (line.startsWith('```')) {
      flushPara();
      inCode = !inCode;
      if (inCode) html.push('<pre><code>');
      else html.push('</code></pre>');
      continue;
    }
    if (inCode) {
      html.push(`${escapeHtml(line)}\n`);
      continue;
    }
    if (line.trim() === '') {
      flushPara();
      continue;
    }
    if (line.startsWith('<div class="wiki-embed"')) {
      flushPara();
      html.push(line);
      continue;
    }
    const hm = line.match(/^(#{1,3})\s+(.+)$/);
    if (hm) {
      flushPara();
      const level = hm[1]!.length;
      html.push(`<h${level}>${inlineFormat(hm[2]!)}</h${level}>`);
      continue;
    }
    if (line.startsWith('- ')) {
      flushPara();
      html.push(`<li>${inlineFormat(line.slice(2))}</li>`);
      continue;
    }
    para.push(line);
  }
  flushPara();
  return html.join('\n');
}

function inlineFormat(s: string): string {
  let out = escapeHtml(s);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    (_m, label: string, href: string) =>
      `<a href="${escapeHtml(href)}" data-wiki-link="${escapeHtml(href)}">${label}</a>`,
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}
