// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { parseArchJsonValue } from '../schema/diagram-spec.js';
import { renderDiagramSemanticHtml } from './render-diagram-html.js';

describe('renderDiagramSemanticHtml', () => {
  it('matches snapshot for a small diagram with properties', () => {
    const spec = parseArchJsonValue({
      nodes: [
        {
          id: 'a',
          type: 'SERVICE',
          title: 'Alpha & Co',
          subtitle: 'Test <service>',
          x: 0,
          y: 0,
          properties: { owner: 'team-a', tier: '1' },
        },
        {
          id: 'b',
          type: 'DATABASE',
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
    const html = renderDiagramSemanticHtml(spec, { title: 'Test diagram' });
    expect(html).toMatchSnapshot();
    expect(html).toContain('&amp;');
    expect(html).toContain('&lt;service&gt;');
    expect(html).toContain('data-node-id="a"');
    expect(html).toContain('Connections');
  });
});
