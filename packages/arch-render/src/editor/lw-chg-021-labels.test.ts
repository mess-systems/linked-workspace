// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-021 AC-4 (F6): edge labels inside a GROUPING frame stay inside it.
 * lw-chg-021 AC-5 (F7): user_avatar text starts below the head, inside the body.
 * Geometry is asserted on the recorded fillText calls.
 */
import { describe, expect, it, vi } from 'vitest';
import type { RenderView } from '@linked-workspace/arch-core';
import { renderDiagram } from './canvas.js';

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

function calls(ctx: CanvasRenderingContext2D): { text: string; x: number; y: number }[] {
  const spy = ctx.fillText as unknown as { mock: { calls: unknown[][] } };
  return spy.mock.calls.map((c) => ({ text: String(c[0]), x: Number(c[1]), y: Number(c[2]) }));
}

const viewport = { offsetX: 0, offsetY: 0, scale: 1 };

describe('lw-chg-021 label and avatar geometry', () => {
  it('[lw-chg-021-agent-dogfooding-fixes/AC-4] a labelled edge inside a frame keeps its label inside the frame', () => {
    const spec = {
      nodes: [
        { id: 'frame', type: 'GROUPING', title: 'Core', subtitle: '', x: 0, y: 0, width: 600, height: 400, kind: 'grouping' },
        { id: 'n1', type: 'APPLICATION_COMPONENT', title: 'One', subtitle: '', x: 60, y: 180, width: 160, height: 80, kind: 'rect' },
        { id: 'n2', type: 'APPLICATION_COMPONENT', title: 'Two', subtitle: '', x: 380, y: 180, width: 160, height: 80, kind: 'rect' },
      ],
      edges: [{ id: 'e1', source: 'n1', target: 'n2', label: 'uses' }],
    } as unknown as RenderView;
    const ctx = mockCtx();
    renderDiagram(ctx, 800, 600, spec, viewport, new Set(), { showGrid: false });
    const label = calls(ctx).find((c) => c.text === 'uses');
    expect(label).toBeDefined();
    expect(label!.y).toBeGreaterThan(24);
    expect(label!.y).toBeLessThan(400);
  });

  it('[lw-chg-021-agent-dogfooding-fixes/AC-5] avatar text stays below the head and inside the body', () => {
    const spec = {
      nodes: [
        {
          id: 'actor',
          type: 'BUSINESS_ACTOR',
          title: 'Very Long Actor Name',
          subtitle: 'maintains the workspace',
          x: 40,
          y: 40,
          width: 160,
          height: 120,
          kind: 'user_avatar',
        },
      ],
      edges: [],
    } as unknown as RenderView;
    const ctx = mockCtx();
    renderDiagram(ctx, 800, 600, spec, viewport, new Set(), { showGrid: false });
    const texts = calls(ctx).filter((c) => c.text.trim().length > 0);
    expect(texts.length).toBeGreaterThan(0);
    const bodyTop = 40 + 120 * 0.46;
    const bodyInset = 40 + 160 * 0.06;
    const headBottom = 40 + 120 * 0.26 + 120 * 0.18;
    for (const t of texts) {
      expect(t.y).toBeGreaterThanOrEqual(bodyTop);
      expect(t.y).toBeGreaterThan(headBottom);
      expect(t.x).toBeGreaterThanOrEqual(bodyInset);
    }
  });
});
