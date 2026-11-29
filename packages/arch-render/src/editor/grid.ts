// SPDX-License-Identifier: AGPL-3.0-only
import type { Viewport } from './viewport.js';
import { gridScreenSpacing } from './grid-spacing.js';
import { getCanvasTheme } from './theme.js';

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  viewport: Viewport,
): void {
  const spacing = gridScreenSpacing(viewport.scale);
  if (spacing === null) return;

  const startX = ((viewport.offsetX % spacing) + spacing) % spacing;
  const startY = ((viewport.offsetY % spacing) + spacing) % spacing;
  const size = spacing >= 16 ? 1.5 : 1;

  ctx.fillStyle = getCanvasTheme().grid;
  for (let x = startX; x < canvasWidth; x += spacing) {
    for (let y = startY; y < canvasHeight; y += spacing) {
      ctx.fillRect(x, y, size, size);
    }
  }
}
