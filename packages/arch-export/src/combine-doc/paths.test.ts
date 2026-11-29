// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { markdownRelativeImageHref } from './paths.js';

describe('markdownRelativeImageHref', () => {
  it('returns basename when PNG sits next to the Markdown file', () => {
    expect(markdownRelativeImageHref('/tmp/report.md', '/tmp/report.png')).toBe('report.png');
  });

  it('returns a subpath when PNG is in a subdirectory of the Markdown directory', () => {
    expect(markdownRelativeImageHref('/tmp/docs/guide.md', '/tmp/docs/img/diagram.png')).toBe(
      'img/diagram.png',
    );
  });

  it('returns a parent-relative path when PNG is outside the Markdown directory', () => {
    expect(markdownRelativeImageHref('/tmp/docs/guide.md', '/tmp/assets/diagram.png')).toBe(
      '../assets/diagram.png',
    );
  });

  it('throws when the relative path is empty (PNG path resolves to the Markdown file directory)', () => {
    expect(() =>
      markdownRelativeImageHref('/tmp/proj/docs/page.md', '/tmp/proj/docs'),
    ).toThrow(/same file path/);
  });

  it('throws when PNG and Markdown paths are the same file', () => {
    expect(() =>
      markdownRelativeImageHref('/tmp/proj/docs/page.md', '/tmp/proj/docs/page.md'),
    ).toThrow(/same file path/);
  });
});
