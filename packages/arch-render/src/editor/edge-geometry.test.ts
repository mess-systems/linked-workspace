// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { RenderNode } from '@linked-workspace/arch-core';
import { computeEdgePath, duplicateOffsetMap, edgePathDistance, edgePathEnd } from './edge-geometry.js';

const vp = { offsetX: 0, offsetY: 0, scale: 1 };

function node(id: string, x: number, y: number): RenderNode {
  return { id, type: 'APPLICATION_SERVICE', title: id, subtitle: '', x, y };
}

describe('computeEdgePath', () => {
  it('defaults to an orthogonal polyline (Elbow) when no routing is set', () => {
    const path = computeEdgePath({}, node('a', 0, 0), node('b', 400, 0), vp);
    expect(path?.kind).toBe('polyline');
  });

  it('routes orthogonally with a Z through the mid X for horizontal layouts', () => {
    // Default node size is 180×80; a at (0,0), b at (400,200).
    const path = computeEdgePath(
      { routing: 'orthogonal' },
      node('a', 0, 0),
      node('b', 400, 200),
      vp,
    );
    expect(path?.kind).toBe('polyline');
    if (path?.kind !== 'polyline') return;
    expect(path.points).toHaveLength(4);
    // Exits the right edge of a at its vertical center.
    expect(path.points[0]).toEqual({ x: 180, y: 40 });
    // Enters the left edge of b at its vertical center.
    expect(path.points[3]).toEqual({ x: 400, y: 240 });
    // Elbow segments are strictly horizontal/vertical.
    for (let i = 0; i < path.points.length - 1; i++) {
      const a = path.points[i]!;
      const b = path.points[i + 1]!;
      expect(a.x === b.x || a.y === b.y).toBe(true);
    }
  });

  it('collapses to a straight segment when centers align', () => {
    const path = computeEdgePath(
      { routing: 'orthogonal' },
      node('a', 0, 0),
      node('b', 400, 0),
      vp,
    );
    expect(path?.kind).toBe('polyline');
    if (path?.kind !== 'polyline') return;
    expect(path.points).toHaveLength(2);
    expect(edgePathEnd(path)).toEqual({ x: 400, y: 40 });
  });

  it('measures distance to the nearest polyline segment', () => {
    const path = computeEdgePath(
      { routing: 'orthogonal' },
      node('a', 0, 0),
      node('b', 400, 0),
      vp,
    );
    if (path?.kind !== 'polyline') throw new Error('expected polyline');
    expect(edgePathDistance(path, 290, 40)).toBe(0);
    expect(edgePathDistance(path, 290, 60)).toBeCloseTo(20);
  });
});

describe('named handles and duplicate offset', () => {
  it('attaches a straight edge to explicit handle points', () => {
    const path = computeEdgePath(
      { routing: 'straight', sourceHandle: 'e', targetHandle: 'w' },
      node('a', 0, 0),
      node('b', 400, 0),
      vp,
    );
    expect(path?.kind).toBe('polyline');
    if (path?.kind !== 'polyline') return;
    expect(path.points).toEqual([
      { x: 180, y: 40 },
      { x: 400, y: 40 },
    ]);
  });

  it('fans duplicate auto edges with alternating perpendicular offsets', () => {
    const offsets = duplicateOffsetMap([
      { id: 'e0', source: 'a', target: 'b' },
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'a', target: 'b' },
    ]);
    expect(offsets.get('e0')).toBe(-8);
    expect(offsets.get('e1')).toBe(8);
    expect(offsets.get('e2')).toBe(-16);
    expect(duplicateOffsetMap([{ id: 'solo', source: 'a', target: 'b' }]).get('solo')).toBe(0);
  });

  it('does not offset manual-route edges against auto siblings', () => {
    const offsets = duplicateOffsetMap([
      { id: 'auto', source: 'a', target: 'b' },
      { id: 'man', source: 'a', target: 'b', routingMode: 'manual' },
    ]);
    expect(offsets.get('auto')).toBe(0);
    expect(offsets.has('man')).toBe(false);
  });

  it('routes a manual polyline through world waypoints', () => {
    const path = computeEdgePath(
      {
        routingMode: 'manual',
        sourceHandle: 'e',
        targetHandle: 'w',
        waypoints: [{ x: 250, y: 40 }],
      },
      node('a', 0, 0),
      node('b', 400, 0),
      vp,
    );
    expect(path?.kind).toBe('polyline');
    if (path?.kind !== 'polyline') return;
    expect(path.points[0]).toEqual({ x: 180, y: 40 });
    expect(path.points[1]).toEqual({ x: 250, y: 40 });
    expect(path.points[2]).toEqual({ x: 400, y: 40 });
  });
});
