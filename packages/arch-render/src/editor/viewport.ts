// SPDX-License-Identifier: AGPL-3.0-only
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import type { RenderNode } from '@linked-workspace/arch-core';

export type Viewport = {
  offsetX: number;
  offsetY: number;
  scale: number;
};

export function worldToScreen(
  viewport: Viewport,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: x * viewport.scale + viewport.offsetX,
    y: y * viewport.scale + viewport.offsetY,
  };
}

export function screenToWorld(
  viewport: Viewport,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: (x - viewport.offsetX) / viewport.scale,
    y: (y - viewport.offsetY) / viewport.scale,
  };
}

export function getNodeCenter(node: RenderNode): { x: number; y: number } {
  const w = node.width ?? NODE_WIDTH;
  const h = node.height ?? NODE_HEIGHT;
  return { x: node.x + w / 2, y: node.y + h / 2 };
}

/** Discrete zoom steps (lw-chg-003 / LW-FR-RND-009); wheel and buttons move between them and snap to 100%. */
export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3] as const;
export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 3;

/** Next discrete zoom step in `dir`, snapping to 100% when the move crosses it. */
export function nextZoomStep(current: number, dir: 1 | -1): number {
  const eps = 1e-6;
  if (dir > 0) {
    const above = ZOOM_STEPS.filter((z) => z > current + eps);
    if (current < 1 - eps && above.length && above[0]! > 1) return 1;
    return above[0] ?? Math.min(MAX_ZOOM, current);
  }
  const below = ZOOM_STEPS.filter((z) => z < current - eps);
  if (current > 1 + eps && below.length && below[below.length - 1]! < 1) return 1;
  return below[below.length - 1] ?? Math.max(MIN_ZOOM, current);
}
