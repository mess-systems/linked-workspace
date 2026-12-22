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
  // lw-chg-033 P2/C2: include routed edge polylines and label rects in bounds.
  for (const edge of spec.edges ?? []) {
    const routed = edge.routed;
    if (routed?.points) {
      for (const pt of routed.points) {
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
      }
    }
    if (routed?.labelRect) {
      minX = Math.min(minX, routed.labelRect.x);
      minY = Math.min(minY, routed.labelRect.y);
      maxX = Math.max(maxX, routed.labelRect.x + routed.labelRect.w);
      maxY = Math.max(maxY, routed.labelRect.y + routed.labelRect.h);
    }
  }
  if (!spec.nodes.length && !isFinite(minX)) {
    // lw-chg-033 P2/C2: small sensible minimum for empty views (was 800x600).
    return { width: 320, height: 200, viewport: { offsetX: 0, offsetY: 0, scale: 1 } };
  }
  const padding = 40;
  // lw-chg-033 P2/C2: content bounds + uniform padding; 320x200 minimum only for tiny content.
  const w = Math.max(maxX - minX + padding * 2, 320);
  const h = Math.max(maxY - minY + padding * 2, 200);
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
