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
