// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-003-crisp-canvas-brand-fonts unit tests: device-pixel alignment,
 * discrete zoom steps, MIN_LABEL_PX, node text areas. E2E carries the
 * display-level scenarios (AC-1..AC-7, AC-11..AC-13).
 */
import { describe, expect, it } from 'vitest';
import { MIN_LABEL_PX, NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { alignToDevicePx, deviceBorderWidth, halfDeviceOffset } from './device-pixel.js';
import { nodeTextAreas } from './nodes.js';
import { nextZoomStep, ZOOM_STEPS } from './viewport.js';

const CHANGE = 'lw-chg-003-crisp-canvas-brand-fonts';

describe(`${CHANGE} device-pixel alignment`, () => {
  it('aligns coordinates to whole device pixels at dpr 1, 1.5 and 2', () => {
    for (const dpr of [1, 1.5, 2]) {
      const v = alignToDevicePx(10.37, dpr);
      expect(Math.abs(v * dpr - Math.round(v * dpr))).toBeLessThan(1e-9);
    }
    expect(alignToDevicePx(10.37, 1)).toBe(10);
    expect(alignToDevicePx(10.37, 2)).toBe(10.5);
  });

  it('border widths are whole device pixels and at least one device pixel', () => {
    for (const dpr of [1, 1.5, 2]) {
      const w = deviceBorderWidth(1.5, dpr);
      expect(w * dpr).toBeGreaterThanOrEqual(1);
      expect(Math.abs(w * dpr - Math.round(w * dpr))).toBeLessThan(1e-9);
    }
    expect(halfDeviceOffset(1.5, 2)).toBe(0.25); // odd device width -> half device px
    expect(halfDeviceOffset(2, 2)).toBe(0);
  });
});

describe(`${CHANGE}/AC-8 discrete zoom steps`, () => {
  it('steps are 50, 75, 100, 125, 150, 200 percent and snap to 100', () => {
    expect(ZOOM_STEPS).toContain(0.5);
    expect(ZOOM_STEPS).toContain(0.75);
    expect(ZOOM_STEPS).toContain(1);
    expect(ZOOM_STEPS).toContain(1.25);
    expect(ZOOM_STEPS).toContain(1.5);
    expect(ZOOM_STEPS).toContain(2);
    expect(nextZoomStep(1, 1)).toBe(1.25);
    expect(nextZoomStep(1, -1)).toBe(0.75);
    expect(nextZoomStep(0.9, 1)).toBe(1); // crossing 100% snaps to it
    expect(nextZoomStep(1.1, -1)).toBe(1);
    expect(nextZoomStep(0.25, -1)).toBe(0.25); // clamped at the range end
    expect(nextZoomStep(3, 1)).toBe(3);
    // whole percent label
    for (const z of ZOOM_STEPS) expect(Math.round(z * 100)).toBe(z * 100);
  });
});

describe(`${CHANGE}/AC-9 minimum label size`, () => {
  it('MIN_LABEL_PX is 8 CSS pixels', () => {
    expect(MIN_LABEL_PX).toBe(8);
  });
});

describe(`${CHANGE}/AC-10 node text areas never overlap`, () => {
  const intersects = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('title, subtitle and props areas do not intersect at zoom 50, 100 and 200 percent', () => {
    for (const scale of [0.5, 1, 2]) {
      const viewport = { offsetX: 0, offsetY: 0, scale };
      const titlePx = 13 * scale;
      const subPx = 11 * scale;
      const areas = nodeTextAreas(
        { x: 0, y: 0 },
        NODE_WIDTH * scale,
        NODE_HEIGHT * scale,
        viewport,
        titlePx,
        subPx,
        true,
        true,
      );
      expect(intersects(areas.title, areas.subtitle)).toBe(false);
      expect(intersects(areas.title, areas.props)).toBe(false);
      expect(intersects(areas.subtitle, areas.props)).toBe(false);
      // props strip sits at the bottom of the node
      expect(areas.props.y + areas.props.h).toBeCloseTo(NODE_HEIGHT * scale - 8 * scale, 6);
    }
  });
});
