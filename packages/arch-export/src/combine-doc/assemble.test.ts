// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { prependDiagramImageAfterTitle } from './assemble.js';

describe('prependDiagramImageAfterTitle', () => {
  it('inserts image and rule after H1 when body starts with H1 blank summary', () => {
    const input = `# My diagram\n\nSummary line.\n\n## Nodes\n\nx`;
    expect(prependDiagramImageAfterTitle(input, './d.png')).toBe(
      `# My diagram\n\n![Architecture diagram](./d.png)\n\n---\n\nSummary line.\n\n## Nodes\n\nx`,
    );
  });

  it('prepends image block when markdown does not match H1 pattern', () => {
    expect(prependDiagramImageAfterTitle('no heading', './d.png')).toBe(
      `![Architecture diagram](./d.png)\n\n---\n\nno heading`,
    );
  });

  it('prepends when first line is not an H1 (non-H1 heading + blank line)', () => {
    expect(prependDiagramImageAfterTitle('Summary\n\nBody', './d.png')).toBe(
      `![Architecture diagram](./d.png)\n\n---\n\nSummary\n\nBody`,
    );
  });

  it('accepts a PNG data URL href', () => {
    const href = 'data:image/png;base64,AAAA';
    expect(prependDiagramImageAfterTitle(`# T\n\nrest`, href)).toContain(
      `![Architecture diagram](${href})`,
    );
  });
});
