// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { renderMermaidFlowchart } from './render-mermaid.js';

describe('renderMermaidFlowchart', () => {
  it('emits one simple arrow per edge and ignores waypoints/handles', () => {
    const text = renderMermaidFlowchart({
      nodes: [
        {
          id: 'gw',
          type: 'APPLICATION_COMPONENT',
          title: 'API Gateway',
          subtitle: '',
          x: 0,
          y: 0,
        },
        {
          id: 'svc',
          type: 'APPLICATION_SERVICE',
          title: 'Service A',
          subtitle: '',
          x: 400,
          y: 0,
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'gw',
          target: 'svc',
          label: 'HTTP request',
          flow: 'read',
          sourceHandle: 'e',
          targetHandle: 'w',
        },
        {
          id: 'e2',
          source: 'gw',
          target: 'svc',
          label: 'Webhook callback',
          flow: 'async',
          routingMode: 'manual',
          waypoints: [
            { x: 200, y: -40 },
            { x: 200, y: 80 },
          ],
        },
      ],
    });
    expect(text).toContain('flowchart LR');
    expect(text).toContain('gw["API Gateway"]');
    expect(text).toContain('svc["Service A"]');
    expect(text).toContain('gw -->|HTTP request| svc');
    expect(text).toContain('gw -.->|Webhook callback| svc');
    expect(text).not.toContain('200');
    expect(text).not.toContain('sourceHandle');
    expect(text).not.toContain('waypoint');
  });
});
