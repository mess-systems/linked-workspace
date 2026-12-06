// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-011-layout-validation-and-placement AC-1: the title-first rule.
 * When a node is too short for both the title and the property line, the
 * property line is dropped and the title area keeps its room.
 */
import { describe, expect, it } from 'vitest';
import { nodeTextAreas } from './nodes.js';
import type { Viewport } from './viewport.js';

const CHANGE = 'lw-chg-011-layout-validation-and-placement';

const viewport = { scale: 1, offsetX: 0, offsetY: 0 } as unknown as Viewport;

describe(`${CHANGE} AC-1 title-first`, () => {
  it(`[${CHANGE}/AC-1] props strip is dropped when the node is too short for title + props`, () => {
    // Height 56: title needs padTop(24) + titleLineH(13*1.25=16.25) + bottomPad(8) = 48.25;
    // props strip is 14 -> total 62.25 > 56, so propsReserve becomes 0.
    const areas = nodeTextAreas({ x: 0, y: 0 }, 160, 56, viewport, 13, 10, true, true);
    expect(areas.props.h).toBe(0);
    expect(areas.title.h).toBeGreaterThan(0);
  });

  it(`[${CHANGE}/AC-1] props strip is kept when there is room for both`, () => {
    const areas = nodeTextAreas({ x: 0, y: 0 }, 160, 80, viewport, 13, 10, true, true);
    expect(areas.props.h).toBe(14);
    expect(areas.title.h).toBeGreaterThan(0);
  });
});
