// SPDX-License-Identifier: AGPL-3.0-only
import type { Viewport } from './viewport.js';
import { gridScreenSpacing } from './grid-spacing.js';
import type { ResolvedPresentation } from './theme.js';
import { alignToDevicePx, deviceBorderWidth, devicePixelRatioOf } from './device-pixel.js';

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  viewport: Viewport,
  pres: ResolvedPresentation,
): void {
  const spacing = gridScreenSpacing(viewport.scale);
  if (spacing === null) return;

  const startX = ((viewport.offsetX % spacing) + spacing) % spacing;
  const startY = ((viewport.offsetY % spacing) + spacing) % spacing;
  const dpr = devicePixelRatioOf(ctx);
  const size = deviceBorderWidth(spacing >= 16 ? 1.5 : 1, dpr);

  ctx.fillStyle = pres.theme.grid;
  for (let x = startX; x < canvasWidth; x += spacing) {
    for (let y = startY; y < canvasHeight; y += spacing) {
      ctx.fillRect(alignToDevicePx(x, dpr), alignToDevicePx(y, dpr), size, size);
    }
  }
}
