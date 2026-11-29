// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { DiagramNode, DiagramSpec } from '../schema/diagram-spec.js';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { hitTestNodeAtWorld } from './hit-test.js';

describe('hitTestNodeAtWorld', () => {
  it('prefers a member node over the GROUPING underlay when both contain the point', () => {
    const frame: DiagramNode = {
      id: 'groupframe:default:g1',
      type: 'GROUPING',
      title: 'G',
      subtitle: '',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    };
    const member: DiagramNode = {
      id: 'el-a',
      type: 'APPLICATION_COMPONENT',
      title: 'A',
      subtitle: '',
      x: 50,
      y: 50,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      archElementId: 'a',
    };
    const spec: DiagramSpec = { nodes: [frame, member], edges: [] };
    const cx = member.x + (member.width ?? NODE_WIDTH) / 2;
    const cy = member.y + (member.height ?? NODE_HEIGHT) / 2;
    expect(hitTestNodeAtWorld(spec, cx, cy)?.id).toBe('el-a');
  });

  it('returns GROUPING when the point is only inside the frame', () => {
    const frame: DiagramNode = {
      id: 'groupframe:default:g1',
      type: 'GROUPING',
      title: 'G',
      subtitle: '',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    };
    const spec: DiagramSpec = { nodes: [frame], edges: [] };
    expect(hitTestNodeAtWorld(spec, 10, 10)?.id).toBe('groupframe:default:g1');
  });
});
