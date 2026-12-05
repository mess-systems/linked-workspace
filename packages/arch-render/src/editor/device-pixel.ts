// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-003 (LW-FR-RND-009): device-pixel alignment helpers. The 2D context
 * transform carries the device pixel ratio, so all drawing code works in CSS
 * pixels; these helpers snap coordinates, border widths and text baselines to
 * whole device pixels.
 */

/** Device pixel ratio of a context: backing size over CSS size (1 headless). */
export function devicePixelRatioOf(ctx: CanvasRenderingContext2D): number {
  const canvas = ctx.canvas as (HTMLCanvasElement & { clientWidth?: number }) | null;
  if (!canvas) return 1;
  const cw = (canvas as HTMLCanvasElement).clientWidth;
  if (!cw) return 1;
  return canvas.width / cw;
}

/** CSS-pixel size of the canvas a context draws on. */
export function cssCanvasSize(ctx: CanvasRenderingContext2D): { width: number; height: number } {
  const canvas = ctx.canvas as HTMLCanvasElement | null;
  if (!canvas) return { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
  const dpr = devicePixelRatioOf(ctx);
  return { width: canvas.width / dpr, height: canvas.height / dpr };
}

/** Round a CSS-pixel length to a whole number of device pixels, back in CSS px. */
export function alignToDevicePx(value: number, dpr: number): number {
  return Math.round(value * dpr) / dpr;
}

/**
 * Border width in CSS px that is a whole number of device pixels and at least
 * one device pixel: `max(1, round(width * dpr)) / dpr`.
 */
export function deviceBorderWidth(cssWidth: number, dpr: number): number {
  return Math.max(1, Math.round(cssWidth * dpr)) / dpr;
}

/** Half-device-pixel offset for odd device-pixel stroke widths (crisp 1px lines). */
export function halfDeviceOffset(cssWidth: number, dpr: number): number {
  return Math.round(cssWidth * dpr) % 2 === 1 ? 0.5 / dpr : 0;
}
