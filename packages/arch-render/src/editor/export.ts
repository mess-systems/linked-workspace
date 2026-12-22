// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderView } from '@linked-workspace/arch-core';
import type { CanvasTheme, PresentationProfile } from '@linked-workspace/arch-core';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { renderDiagram } from './canvas.js';
import type { Viewport } from './viewport.js';

export type ExportResult = {
  canvas: HTMLCanvasElement;
  viewport: Viewport;
};

/** Width, height, and viewport for export layout (browser or Node canvas). */
export type DiagramExportLayout = {
  width: number;
  height: number;
  viewport: Viewport;
};

/** Bounds + padding for off-screen export (scale 1, top-left fit, matches arch-editor export style). */
export function computeDiagramExportLayout(spec: RenderView): DiagramExportLayout {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of spec.nodes) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    // lw-chg-021 AC-2 (friction F4): actual node and frame sizes, not the defaults,
    // otherwise wide nodes and GROUPING borders are clipped in exports and previews.
    maxX = Math.max(maxX, node.x + (node.width ?? NODE_WIDTH));
    maxY = Math.max(maxY, node.y + (node.height ?? NODE_HEIGHT));
  }
  if (!spec.nodes.length) {
    return { width: 800, height: 600, viewport: { offsetX: 0, offsetY: 0, scale: 1 } };
  }
  const padding = 40;
  const w = Math.max(maxX - minX + padding * 2, 800);
  const h = Math.max(maxY - minY + padding * 2, 600);
  return {
    width: Math.ceil(w),
    height: Math.ceil(h),
    viewport: { offsetX: -minX + padding, offsetY: -minY + padding, scale: 1 },
  };
}

/**
 * Off-screen export: scale 1, top-left fit, no grid (matches arch-editor export style).
 * Without an explicit `theme` the light brand tokens apply (the pre-P7.4
 * behaviour of forcing the light theme); pass `theme`/`profile` to export
 * with a different resolved presentation.
 */
export function renderDiagramExport(
  spec: RenderView,
  options?: { showLegend?: boolean; theme?: CanvasTheme; profile?: PresentationProfile },
): ExportResult {
  const layout = computeDiagramExportLayout(spec);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not get 2d context');
  }

  renderDiagram(ctx, layout.width, layout.height, spec, layout.viewport, new Set(), {
    showGrid: false,
    showLegend: options?.showLegend ?? false,
    theme: options?.theme,
    profile: options?.profile,
  });

  return { canvas, viewport: layout.viewport };
}
