// SPDX-License-Identifier: AGPL-3.0-only
const FOLD_RATIO = 0.18;

function foldSize(w: number, h: number): number {
  return Math.min(w, h) * FOLD_RATIO;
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
  const fold = foldSize(w, h);
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - fold, y);
  ctx.lineTo(x + w, y + fold);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

/** Inner fold lines so the corner reads as a folded sheet of paper. */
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
  const fold = foldSize(w, h);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x + w - fold, y);
  ctx.lineTo(x + w - fold, y + fold);
  ctx.lineTo(x + w, y + fold);
  ctx.stroke();
}
