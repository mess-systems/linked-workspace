// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { RenderNode } from '@linked-workspace/arch-core';
import {
  currentRouteAnchors,
  fullRoutePoints,
  insertWaypointOnRoute,
  isRouteStale,
  orthogonalizePoints,
  orthogonalizedInteriorWaypoints,
  seedWaypointsFromOrthogonal,
  seedWaypointsFromStraight,
} from './edge-route.js';
import { SNAP_GRID, snapWaypoint } from './snap-align.js';
import { handlesForNode, hitTestHandleAtWorld } from './handles.js';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';

function node(id: string, x: number, y: number, extra: Partial<RenderNode> = {}): RenderNode {
  return { id, type: 'APPLICATION_SERVICE', title: id, subtitle: '', x, y, ...extra };
}

describe('handlesForNode', () => {
  it('adds data and control handles for datastore-like nodes', () => {
    const ids = handlesForNode(node('db', 0, 0, { type: 'SYSTEM_SOFTWARE', kind: 'cylinder' })).map((h) => h.id);
    expect(ids).toEqual(['n', 'e', 's', 'w', 'control', 'data']);
    expect(handlesForNode(node('svc', 0, 0)).map((h) => h.id)).toEqual(['n', 'e', 's', 'w']);
  });

  it('hits the extra data handle on the south edge', () => {
    const db = node('db', 100, 80, { type: 'SYSTEM_SOFTWARE', kind: 'cylinder', width: NODE_WIDTH, height: NODE_HEIGHT });
    const x = 100 + NODE_WIDTH * 0.72;
    const y = 80 + NODE_HEIGHT;
    expect(hitTestHandleAtWorld(db, x, y, 1)).toBe('data');
  });

  it('does not treat a click inside the node body as a handle', () => {
    const n = node('svc', 100, 80, { width: NODE_WIDTH, height: NODE_HEIGHT });
    expect(hitTestHandleAtWorld(n, 100 + NODE_WIDTH / 2, 80 + NODE_HEIGHT / 2, 0.25)).toBeNull();
    expect(hitTestHandleAtWorld(n, 100 + NODE_WIDTH, 80 + NODE_HEIGHT / 2, 1)).toBe('e');
  });
});

describe('manual route helpers', () => {
  it('seeds interior waypoints from the orthogonal auto path', () => {
    const wps = seedWaypointsFromOrthogonal(node('a', 0, 0), node('b', 400, 200), 'e', 'w');
    expect(wps.length).toBeGreaterThan(0);
    expect(wps.every((p) => p.x !== 0 || p.y !== 0)).toBe(true);
  });

  it('flags a route stale after a large endpoint move', () => {
    const a = node('a', 0, 0);
    const b = node('b', 400, 0);
    const anchors = currentRouteAnchors(a, b, 'e', 'w');
    expect(isRouteStale(anchors, a, b, 'e', 'w')).toBe(false);
    const moved = node('b', 400, 200);
    expect(isRouteStale(anchors, a, moved, 'e', 'w')).toBe(true);
  });

  it('seeds a freeform midpoint that is not forced onto an elbow', () => {
    const wps = seedWaypointsFromStraight(node('a', 0, 0), node('b', 400, 200), 'e', 'w');
    expect(wps).toHaveLength(1);
    const p = wps[0]!;
    expect(p.x === 0 || p.y === 0).toBe(false);
    expect(p.x === 400 || p.y === 200).toBe(false);
  });

  it('inserts a waypoint on the closest segment', () => {
    const r = insertWaypointOnRoute(node('a', 0, 0), node('b', 400, 0), [], 250, 40, 'e', 'w');
    expect(r.waypoints).toHaveLength(1);
    expect(r.waypoints[0]).toEqual({ x: 250, y: 40 });
  });

  it('orthogonalizes a freeform bend into an L', () => {
    const pts = orthogonalizePoints([
      { x: 0, y: 0 },
      { x: 40, y: 20 },
    ]);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 40, y: 20 });
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      expect(a.x === b.x || a.y === b.y).toBe(true);
    }
  });

  it('rebuilds interior waypoints as orthogonal elbows', () => {
    const a = node('a', 0, 0);
    const b = node('b', 400, 0);
    const wps = orthogonalizedInteriorWaypoints(a, b, [{ x: 200, y: 80 }], 'e', 'w');
    expect(wps.length).toBeGreaterThan(0);
    const pts = fullRoutePoints(a, b, wps, 'e', 'w');
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i]!;
      const q = pts[i + 1]!;
      expect(p.x === q.x || p.y === q.y).toBe(true);
    }
  });
});

describe('snapWaypoint', () => {
  it('snaps to a nearby node edge and returns a guide', () => {
    const other = { id: 'n', x: 300, y: 100, width: 180, height: 80 };
    const r = snapWaypoint(302, 141, [other], [], 1);
    expect(r.x).toBe(300);
    expect(r.guides?.v).toEqual([300]);
  });

  it('falls back to the grid when nothing is in range', () => {
    const r = snapWaypoint(37, 51, [], [], 1);
    expect(r.x).toBe(Math.round(37 / SNAP_GRID) * SNAP_GRID);
    expect(r.y).toBe(Math.round(51 / SNAP_GRID) * SNAP_GRID);
    expect(r.guides).toBeNull();
  });
});
