// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { RenderNode } from '@linked-workspace/arch-core';
import { connectPreviewEndpoints, nearestSidePoint } from './connect-preview.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

function node(id: string, x: number, y: number, w = 180, h = 80): RenderNode {
  return { id, type: 'APPLICATION_SERVICE', title: id, subtitle: '', x, y, width: w, height: h };
}

describe('nearestSidePoint', () => {
  it('returns the boundary point on the ray from the center', () => {
    const n = node('a', 0, 0);
    // Cursor far to the right: the east side midpoint.
    expect(nearestSidePoint(n, { x: 500, y: 40 })).toEqual({ x: 180, y: 40 });
    // Cursor below: the south side midpoint.
    expect(nearestSidePoint(n, { x: 90, y: 500 })).toEqual({ x: 90, y: 80 });
    // Diagonal: the corner region clamps to the nearer side.
    const p = nearestSidePoint(n, { x: 400, y: 400 });
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(180);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThanOrEqual(80);
  });
});

describe(`${CHANGE} P3 connect preview endpoints`, () => {
  it(`[${CHANGE}/AC-22] starts at the used port when a handle is set`, () => {
    const a = node('a', 0, 0);
    const b = node('b', 400, 0);
    // Source handle 'e' (east side midpoint of a 180x80 node at 0,0).
    const { start } = connectPreviewEndpoints(a, { x: 500, y: 40 }, 'e', b, 1);
    expect(start).toEqual({ x: 180, y: 40 });
  });

  it(`[${CHANGE}/AC-22] starts at the nearest side point when no handle is used`, () => {
    const a = node('a', 0, 0);
    const { start } = connectPreviewEndpoints(a, { x: 90, y: 500 }, null, null, 1);
    expect(start).toEqual({ x: 90, y: 80 });
  });

  it(`[${CHANGE}/AC-22] snaps the end to the target port while hovering a target`, () => {
    const a = node('a', 0, 0);
    const b = node('b', 400, 0);
    // Hovering b near its west side: the end snaps to b's west port (400, 40),
    // not the raw cursor position.
    const { end } = connectPreviewEndpoints(a, { x: 410, y: 45 }, null, b, 1);
    expect(end).toEqual({ x: 400, y: 40 });
  });

  it(`[${CHANGE}/AC-22] does not snap while hovering the source itself`, () => {
    const a = node('a', 0, 0);
    const { end } = connectPreviewEndpoints(a, { x: 90, y: 40 }, null, a, 1);
    expect(end).toEqual({ x: 90, y: 40 });
  });
});
