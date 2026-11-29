// SPDX-License-Identifier: AGPL-3.0-only
const INSET_RATIO = 0.12;

export function pathOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  _scale: number,
): void {
  void _scale;
  const inset = w * INSET_RATIO;
  ctx.moveTo(x + inset, y);
  ctx.lineTo(x + w - inset, y);
  ctx.lineTo(x + w, y + h / 2);
  ctx.lineTo(x + w - inset, y + h);
  ctx.lineTo(x + inset, y + h);
  ctx.lineTo(x, y + h / 2);
  ctx.closePath();
}
