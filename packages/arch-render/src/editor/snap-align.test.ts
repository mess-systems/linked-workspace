// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import {
  SNAP_GRID,
  SNAP_MIN_H,
  SNAP_MIN_W,
  snapNodePosition,
  snapNodeResize,
} from './snap-align.js';

const other = { id: 'other', x: 300, y: 100, width: 180, height: 80 };

describe('snapNodePosition', () => {
  it('snaps left edge to another node left and returns a vertical guide', () => {
    const drag = { id: 'drag', x: 0, y: 0, width: 180, height: 80 };
    // Propose x near other's left (300)
    const r = snapNodePosition(302, 50, drag, [other], new Set(['drag']), 1);
    expect(r.x).toBe(300);
    expect(r.guides?.v).toEqual([300]);
  });

  it('falls back to grid when nothing is in range (no guides)', () => {
    const drag = { id: 'drag', x: 0, y: 0, width: 180, height: 80 };
    const r = snapNodePosition(37, 51, drag, [other], new Set(['drag']), 1);
    expect(r.x).toBe(Math.round(37 / SNAP_GRID) * SNAP_GRID);
    expect(r.y).toBe(Math.round(51 / SNAP_GRID) * SNAP_GRID);
    expect(r.guides).toBeNull();
  });

  it('excludes moving ids from targets', () => {
    const drag = { id: 'drag', x: 0, y: 0, width: 180, height: 80 };
    const twin = { id: 'twin', x: 300, y: 100, width: 180, height: 80 };
    const r = snapNodePosition(302, 50, drag, [twin], new Set(['drag', 'twin']), 1);
    expect(r.guides).toBeNull();
    expect(r.x).toBe(Math.round(302 / SNAP_GRID) * SNAP_GRID);
  });
});

describe('snapNodeResize', () => {
  it('SE: snaps right edge to another node left and returns a vertical guide', () => {
    // Resizing node top-left at 100,100; right near 300
    const rect = { x: 100, y: 100, width: 195, height: 80 };
    const r = snapNodeResize(rect, 'se', [other], new Set(['self']), 1);
    expect(r.width).toBe(200); // 300 - 100
    expect(r.x).toBe(100);
    expect(r.y).toBe(100);
    expect(r.guides?.v).toEqual([300]);
  });

  it('NW: snaps left/top; opposite (bottom-right) corner stays fixed', () => {
    // Node 100,100 180x80 → BR at 280,180. Snap left toward other's left (300) — too far.
    // Put a target at x=120, y=120.
    const target = { id: 't', x: 120, y: 120, width: 100, height: 40 };
    const rect = { x: 118, y: 118, width: 162, height: 62 }; // BR still 280,180
    const r = snapNodeResize(rect, 'nw', [target], new Set(['self']), 1);
    expect(r.x).toBe(120);
    expect(r.y).toBe(120);
    expect(r.x + r.width).toBe(280);
    expect(r.y + r.height).toBe(180);
    expect(r.guides?.v).toEqual([120]);
    expect(r.guides?.h).toEqual([120]);
  });

  it('SE: center-x snap changes width, not translation of the whole box', () => {
    // other center-x = 300 + 90 = 390. Resize so our center is near 390 with left fixed at 100.
    // Proposed width 280 → center = 240; need width ~ 580 for center 390? Wait.
    // other.x + other.width/2 = 390. With left at 100, width = 2*(390-100) = 580.
    const rect = { x: 100, y: 100, width: 585, height: 80 };
    const r = snapNodeResize(rect, 'se', [other], new Set(['self']), 1);
    expect(r.x).toBe(100);
    expect(r.width).toBe(580);
    expect(r.guides?.v).toEqual([390]);
  });

  it('skips snap that would go below min size (no guide on that axis)', () => {
    // Right edge at 200; target lines at 194/194.5/195 → max snapped width 95 < MIN_W
    const target = { id: 't', x: 194, y: 500, width: 1, height: 1 };
    const rect = { x: 100, y: 100, width: 100, height: 80 };
    const r = snapNodeResize(rect, 'se', [target], new Set(['self']), 1, {
      minW: SNAP_MIN_W,
      minH: SNAP_MIN_H,
    });
    expect(r.width).toBeGreaterThanOrEqual(SNAP_MIN_W);
    expect(r.guides?.v ?? []).toEqual([]);
  });

  it('excludes the resizing node from targets', () => {
    const self = { id: 'self', x: 100, y: 100, width: 180, height: 80 };
    // Propose right near self's own right — must not snap to self
    const rect = { x: 100, y: 100, width: 178, height: 78 };
    const far = { id: 'far', x: 900, y: 900, width: 180, height: 80 };
    const r = snapNodeResize(rect, 'se', [self, far], new Set(['self']), 1);
    expect(r.guides).toBeNull();
    // Without exclude, self right=280 would catch width 178 (right 278)
    expect(r.width).not.toBe(180);
  });

  it('falls back to grid on the moving edge when nothing is in range (no guides)', () => {
    const far = { id: 'far', x: 900, y: 900, width: 180, height: 80 };
    const rect = { x: 100, y: 100, width: 137, height: 73 };
    const r = snapNodeResize(rect, 'se', [far], new Set(['self']), 1);
    expect(r.width).toBe(Math.round((100 + 137) / SNAP_GRID) * SNAP_GRID - 100);
    expect(r.height).toBe(Math.max(SNAP_MIN_H, Math.round((100 + 73) / SNAP_GRID) * SNAP_GRID - 100));
    expect(r.guides).toBeNull();
  });
});
