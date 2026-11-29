// SPDX-License-Identifier: AGPL-3.0-only
import { pathEllipse } from '../ellipse.js';

const ELLIPSE_RATIO = 0.16;
const MIN_ELLIPSE_HALF_HEIGHT = 4;

function ellipseHalfHeight(h: number): number {
  return Math.max(MIN_ELLIPSE_HALF_HEIGHT, h * ELLIPSE_RATIO);
}

export function pathOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  _scale: number,
): void {
  void _scale;
  const ry = ellipseHalfHeight(h);
  const rx = w / 2;
  const cx = x + rx;
  ctx.moveTo(x, y + ry);
  pathEllipse(ctx, cx, y + ry, rx, ry, 0, Math.PI, 0, false);
  ctx.lineTo(x + w, y + h - ry);
  pathEllipse(ctx, cx, y + h - ry, rx, ry, 0, 0, Math.PI, false);
  ctx.lineTo(x, y + ry);
  ctx.closePath();
}

/** Visible front of the lid so the cylinder reads as 3-D, drawn on top of the body fill. */
export function decorate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  strokeColor: string,
  lineWidth: number,
): void {
  void scale;
  const ry = ellipseHalfHeight(h);
  const rx = w / 2;
  const cx = x + rx;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  pathEllipse(ctx, cx, y + ry, rx, ry, 0, 0, Math.PI, false);
  ctx.stroke();
}
