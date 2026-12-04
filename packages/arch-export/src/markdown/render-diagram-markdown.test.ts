// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { validateRenderView } from '@linked-workspace/arch-core';
import { renderDiagramMarkdown } from './render-diagram-markdown.js';

describe('renderDiagramMarkdown', () => {
  it('matches snapshot for a small diagram with properties', () => {
    const spec = validateRenderView({
      nodes: [
        {
          id: 'a',
          type: 'APPLICATION_SERVICE',
          title: 'Alpha & Co',
          subtitle: 'Test <service>',
          x: 0,
          y: 0,
          properties: { owner: 'team-a', tier: '1' },
        },
        {
          id: 'b',
          type: 'SYSTEM_SOFTWARE',
          title: 'Beta DB',
          subtitle: 'store',
          x: 200,
          y: 0,
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'a',
          target: 'b',
          label: 'SQL',
          properties: { encrypted: 'true' },
        },
      ],
    });
    const md = renderDiagramMarkdown(spec, { title: 'Test diagram' });
    expect(md).toMatchSnapshot();
    expect(md).toContain('Alpha & Co');
    expect(md).toContain('## Connections');
    expect(md).toContain('Edge properties');
  });
});
