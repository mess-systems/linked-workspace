// SPDX-License-Identifier: AGPL-3.0-only
import { parseWikiTokens, renderPagePreviewHtml, slugifyPageRef } from './wikilinks.js';
import { describe, expect, it } from 'vitest';

describe('wikilinks', () => {
  it('parses page, element, and embed tokens', () => {
    const tokens = parseWikiTokens(
      'See [[Overview]] and [[el:auth]] then ![[platform-context:data-flow]].',
    );
    expect(tokens).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'page', slug: 'overview', label: 'Overview' },
      { kind: 'text', text: ' and ' },
      { kind: 'element', elementId: 'auth', label: 'auth' },
      { kind: 'text', text: ' then ' },
      { kind: 'embed', modelId: 'platform-context', viewId: 'data-flow' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('slugifies page refs', () => {
    expect(slugifyPageRef('My Cool Page')).toBe('my-cool-page');
    expect(slugifyPageRef('guides/Overview.md')).toBe('guides/overview');
  });

  it('renders preview HTML with wiki anchors', () => {
    const html = renderPagePreviewHtml('# Hi\n\nGo [[Home]].');
    expect(html).toContain('<h1>');
    expect(html).toContain('data-wiki-link="#page/home"');
  });
});

describe('LW-FR-WIK-002 element deep-link', () => {
  it('element token renders an #el/ anchor for canvas selection', () => {
    const html = renderPagePreviewHtml('See [[el:auth-service]].');
    expect(html).toContain('data-wiki-link="#el/auth-service"');
  });

  it('unknown element id still parses as element token (client shows message)', () => {
    const tokens = parseWikiTokens('[[el:nonexistent]]');
    expect(tokens[0]).toEqual({ kind: 'element', elementId: 'nonexistent', label: 'nonexistent' });
  });
});

describe('A3 wiki tokens inside code are literal', () => {
  it('inline code span keeps [[...]] as text', () => {
    const tokens = parseWikiTokens('Use `[[el:api]]` syntax and [[Real Page]].');
    expect(tokens).toEqual([
      { kind: 'text', text: 'Use `[[el:api]]` syntax and ' },
      { kind: 'page', slug: 'real-page', label: 'Real Page' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('fenced code block keeps [[...]] and ![[...]] as text', () => {
    const md = 'Example:\n\n```\n[[el:db]] and ![[m:v]]\n```\n\nThen [[Overview]].';
    const tokens = parseWikiTokens(md);
    expect(tokens.filter((t) => t.kind !== 'text')).toEqual([
      { kind: 'page', slug: 'overview', label: 'Overview' },
    ]);
    expect(tokens.map((t) => (t.kind === 'text' ? t.text : '')).join('')).toContain('[[el:db]]');
    expect(tokens.map((t) => (t.kind === 'text' ? t.text : '')).join('')).toContain('![[m:v]]');
  });

  it('unterminated fence still protects the rest of the document', () => {
    const tokens = parseWikiTokens('```\n[[el:x]]\nno closing fence [[Page]]');
    expect(tokens.every((t) => t.kind === 'text')).toBe(true);
  });

  it('rendered HTML shows code content literally, not as links', () => {
    const html = renderPagePreviewHtml('`[[el:api]]` and [[Home]]');
    expect(html).toContain('<code>[[el:api]]</code>');
    expect(html).toContain('data-wiki-link="#page/home"');
    expect(html).not.toContain('#el/api');
  });
});
