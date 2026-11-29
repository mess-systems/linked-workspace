// SPDX-License-Identifier: AGPL-3.0-only
import { pathRoundRect } from '../round-rect.js';

const HEAD_RADIUS_RATIO = 0.18;
const HEAD_CY_RATIO = 0.26;
const BODY_TOP_RATIO = 0.46;
const BODY_INSET_RATIO = 0.06;

/** Body (the rounded shoulders rectangle below the head) is the closed outline. */
export function pathOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
): void {
  const inset = w * BODY_INSET_RATIO;
  const bodyTop = y + h * BODY_TOP_RATIO;
  pathRoundRect(ctx, x + inset, bodyTop, w - inset * 2, y + h - bodyTop, 8 * scale);
}

/** Head circle with matching dark fill so it doesn't double-stroke through the body. */
export function decorate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  strokeColor: string,
  lineWidth: number,
  fillColor = '#0d1117',
): void {
  void scale;
  const headR = h * HEAD_RADIUS_RATIO;
  const headCx = x + w / 2;
  const headCy = y + h * HEAD_CY_RATIO;
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.arc(headCx, headCy, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(headCx, headCy, headR, 0, Math.PI * 2);
  ctx.stroke();
}
