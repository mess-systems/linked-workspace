// SPDX-License-Identifier: AGPL-3.0-only
import { pathRoundRect } from '../round-rect.js';

export const RECT_RADIUS = 8;

/** Closed rounded-rect path on the current ctx, scaled corner radius. */
export function pathOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
): void {
  pathRoundRect(ctx, x, y, w, h, RECT_RADIUS * scale);
}
