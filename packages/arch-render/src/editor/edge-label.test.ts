// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import type { RenderNode } from '@linked-workspace/arch-core';
import { edgeLabelRect, edgeLabelsVisibleAt } from './edge-label.js';
import type { EdgePath } from './edge-geometry.js';

const vp = { offsetX: 0, offsetY: 0, scale: 1 };

const path: EdgePath = {
  kind: 'polyline',
  points: [
    { x: 180, y: 40 },
    { x: 400, y: 40 },
  ],
  labelX: 290,
  labelY: 40,
};

/** Deterministic measure: 6 px per character at scale 1. */
const measure = (text: string, scale: number): number => text.length * 6 * scale;

function node(id: string, x: number, y: number, w = 180, h = 80): RenderNode {
  return { id, type: 'APPLICATION_SERVICE', title: id, subtitle: '', x, y, width: w, height: h };
}

describe('edgeLabelRect (lw-chg-032 P5.1)', () => {
  it('centers the rectangle on the path label anchor with padding', () => {
    const rect = edgeLabelRect({ label: 'HTTPS' }, path, vp, measure);
    // width = 5 chars * 6 + 8 padding = 38, height = 16
    expect(rect.w).toBe(38);
    expect(rect.h).toBe(16);
    expect(rect.x).toBe(290 - 19);
    expect(rect.y).toBe(40 - 8);
  });

  it('returns a default-size rectangle at the anchor for an empty label', () => {
    const rect = edgeLabelRect({ label: '' }, path, vp, measure);
    expect(rect.w).toBe(80);
    expect(rect.h).toBe(16);
    expect(rect.x).toBe(290 - 40);
    expect(rect.y).toBe(40 - 8);
  });

  it('scales with the viewport zoom', () => {
    const zoomed = { offsetX: 0, offsetY: 0, scale: 2 };
    const rect = edgeLabelRect({ label: 'HTTPS' }, path, zoomed, measure);
    expect(rect.w).toBe(5 * 6 * 2 + 8 * 2);
    expect(rect.h).toBe(32);
  });

  it('nudges the label off an overlapping node box', () => {
    // Node sits right on the label anchor (290, 40).
    const n = node('n1', 200, 0);
    const rect = edgeLabelRect({ label: 'HTTPS' }, path, vp, measure, [n]);
    // Pushed above the node: node top is y=0, so the label sits above it.
    expect(rect.y + rect.h).toBeLessThanOrEqual(0 - 4 + 1e-9);
  });

  it('does not nudge an empty label', () => {
    const n = node('n1', 200, 0);
    const rect = edgeLabelRect({ label: '' }, path, vp, measure, [n]);
    expect(rect.y).toBe(40 - 8);
  });

  it('edgeLabelsVisibleAt follows the MIN_LABEL_PX level-of-detail gate', () => {
    expect(edgeLabelsVisibleAt({ offsetX: 0, offsetY: 0, scale: 1 })).toBe(true);
    expect(edgeLabelsVisibleAt({ offsetX: 0, offsetY: 0, scale: 0.5 })).toBe(false);
  });
});
