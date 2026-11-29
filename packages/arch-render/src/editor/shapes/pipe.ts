// SPDX-License-Identifier: AGPL-3.0-only
import { pathRoundRect } from '../round-rect.js';

/** Horizontal pill: a rounded rectangle whose corner radius equals half the height. */
export function pathOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  _scale: number,
): void {
  void _scale;
  const r = Math.min(h / 2, w / 2);
  pathRoundRect(ctx, x, y, w, h, r);
}
