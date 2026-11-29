// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { DiagramNode } from '../schema/diagram-spec.js';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import {
  hitTestConnectPortAtWorld,
  hitTestQuickAddAtWorld,
  hitTestResizeCornerAtWorld,
  quickAddCenterWorld,
  quickAddNodeOriginWorld,
} from './selection-chrome.js';

function node(partial: Partial<DiagramNode> = {}): DiagramNode {
  return {
    id: 'n1',
    type: 'APPLICATION_COMPONENT',
    title: 'A',
    subtitle: '',
    x: 100,
    y: 80,
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    ...partial,
  };
}

describe('selection-chrome hit tests', () => {
  it('hits east connect port at the midpoint of the right edge', () => {
    const n = node();
    expect(hitTestConnectPortAtWorld(n, 100 + NODE_WIDTH, 80 + NODE_HEIGHT / 2, 1)).toBe('e');
    expect(hitTestConnectPortAtWorld(n, 100 + NODE_WIDTH / 2, 80, 1)).toBe('n');
    expect(hitTestConnectPortAtWorld(n, 40, 40, 1)).toBeNull();
  });

  it('hits the SE resize corner and not the node center', () => {
    const n = node();
    expect(hitTestResizeCornerAtWorld(n, 100 + NODE_WIDTH, 80 + NODE_HEIGHT, 1)).toBe('se');
    expect(hitTestResizeCornerAtWorld(n, 100, 80, 1)).toBe('nw');
    expect(hitTestResizeCornerAtWorld(n, 100 + NODE_WIDTH / 2, 80 + NODE_HEIGHT / 2, 1)).toBeNull();
  });

  it('hits the quick-add button to the right of the node', () => {
    const n = node();
    const c = quickAddCenterWorld(n);
    expect(hitTestQuickAddAtWorld(n, c.x, c.y, 1)).toBe(true);
    expect(hitTestQuickAddAtWorld(n, 100 + NODE_WIDTH / 2, 80 + NODE_HEIGHT / 2, 1)).toBe(false);
    const origin = quickAddNodeOriginWorld(n);
    expect(origin.x).toBeGreaterThan(n.x + NODE_WIDTH);
    expect(origin.y).toBe(n.y);
  });
});
