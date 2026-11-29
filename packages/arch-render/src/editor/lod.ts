// SPDX-License-Identifier: AGPL-3.0-only
/** How much per-node / per-edge detail to paint. */
export type DrawLod = 'full' | 'medium' | 'simple';

export function lodForScale(scale: number): DrawLod {
  if (scale < 0.28) return 'simple';
  if (scale < 0.55) return 'medium';
  return 'full';
}

export function isOffscreen(
  x: number,
  y: number,
  w: number,
  h: number,
  canvasWidth: number,
  canvasHeight: number,
  pad = 24,
): boolean {
  return x + w < -pad || y + h < -pad || x > canvasWidth + pad || y > canvasHeight + pad;
}
