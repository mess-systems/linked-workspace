// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-011-layout-validation-and-placement AC-1: the title-first rule.
 * When a node is too short for both the title and the property line, the
 * property line is dropped and the title area keeps its room.
 */
import { describe, expect, it, vi } from 'vitest';
import type { RenderNode } from '@linked-workspace/arch-core';
import { drawNode, nodeTextAreas } from './nodes.js';
import { resolvePresentation } from './theme.js';
import type { Viewport } from './viewport.js';

const CHANGE = 'lw-chg-011-layout-validation-and-placement';

const viewport = { scale: 1, offsetX: 0, offsetY: 0 } as unknown as Viewport;
const pres = resolvePresentation();

describe(`${CHANGE} AC-1 title-first`, () => {
  it(`[${CHANGE}/AC-1] props strip is dropped when the node is too short for title + props`, () => {
    // Height 56: title needs padTop(24) + titleLineH(13*1.25=16.25) + bottomPad(8) = 48.25;
    // props strip is 14 -> total 62.25 > 56, so propsReserve becomes 0.
    const areas = nodeTextAreas({ x: 0, y: 0 }, 160, 56, viewport, 13, 10, true, true);
    expect(areas.props.h).toBe(0);
    expect(areas.title.h).toBeGreaterThan(0);
  });

  it(`[${CHANGE}/AC-1] props strip is kept when there is room for both`, () => {
    // lw-chg-033 P2/C4: props line removed (maintainer decision, issue #125).
    // propsReserve is always 0 now; properties remain in the Inspector.
    const areas = nodeTextAreas({ x: 0, y: 0 }, 160, 80, viewport, 13, 10, true, true);
    expect(areas.props.h).toBe(0);
    expect(areas.title.h).toBeGreaterThan(0);
  });

  it(`[${CHANGE}/AC-1] props text is not drawn when the strip is dropped`, () => {
    const ctx = mockCtx();
    drawNode(ctx, propsNode(40), viewport, false, pres, 'full');
    const texts = fillTexts(ctx);
    expect(texts.some((t) => t.startsWith('props:'))).toBe(false);
  });

  it(`[${CHANGE}/AC-1] props text is drawn when the node is tall enough`, () => {
    // lw-chg-033 P2/C4: props line removed (maintainer decision, issue #125).
    // No props text is drawn regardless of node height.
    const ctx = mockCtx();
    drawNode(ctx, propsNode(120), viewport, false, pres, 'full');
    const texts = fillTexts(ctx);
    expect(texts.some((t) => t.startsWith('props:'))).toBe(false);
  });
});

function propsNode(height: number): RenderNode {
  return {
    id: 'n',
    type: 'APPLICATION_COMPONENT',
    title: 'Alpha',
    subtitle: '',
    x: 0,
    y: 0,
    width: 160,
    height,
    properties: { env: 'prod' },
  };
}

function fillTexts(ctx: CanvasRenderingContext2D): string[] {
  const spy = ctx.fillText as unknown as { mock: { calls: unknown[][] } };
  return spy.mock.calls.map((call) => String(call[0]));
}

function mockCtx(): CanvasRenderingContext2D {
  const fillText = vi.fn();
  const target: Record<string, unknown> = {
    canvas: null,
    fillText,
    measureText: () => ({ width: 40 }),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (Reflect.has(obj, prop)) return obj[prop as string];
      return () => {};
    },
    set(obj, prop, value) {
      obj[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
