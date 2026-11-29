// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Elliptical arc on the current path. Uses `ellipse()` when available; otherwise
 * `arc()` with scale/rotate (for engines like Lightpanda without `ellipse`).
 */
export function pathEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radiusX: number,
  radiusY: number,
  rotation: number,
  startAngle: number,
  endAngle: number,
  anticlockwise?: boolean,
): void {
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(cx, cy, radiusX, radiusY, rotation, startAngle, endAngle, anticlockwise);
    return;
  }
  if (radiusX <= 0 || radiusY <= 0) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.scale(1, radiusY / radiusX);
  ctx.arc(0, 0, radiusX, startAngle, endAngle, anticlockwise);
  ctx.restore();
}
