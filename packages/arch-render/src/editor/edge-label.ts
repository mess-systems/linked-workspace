// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderEdge, RenderNode } from '@linked-workspace/arch-core';
import { MIN_LABEL_PX } from './constants.js';
import { GROUPING_HEADER_BAND_H } from './edge-router.js';
import type { EdgePath } from './edge-geometry.js';
import type { Viewport } from './viewport.js';
import { worldToScreen } from './viewport.js';

/** Text measurement callback: label width in screen px at the given viewport scale. */
export type EdgeLabelMeasure = (text: string, viewportScale: number) => number;

export type EdgeLabelRect = { x: number; y: number; w: number; h: number };

/** Default width (screen px at scale 1) of the rectangle used for an empty label. */
const EMPTY_LABEL_WIDTH_PX = 80;

/**
 * lw-chg-032 P5 (design D.1): the single source of truth for the edge label
 * rectangle, shared by drawEdge and hitTestEdgeLabelAtWorld. All values are
 * screen px. For an empty label it returns a default-size rectangle at the
 * path anchor so the inline editor can open on a new edge. When `nodes` is
 * given, the rectangle is nudged off node boxes (a GROUPING frame only owns
 * its title band, lw-chg-021 AC-4/F6).
 *
 * lw-chg-032 P8.6 (design F): when the edge carries router-attached geometry
 * with a label rectangle, the router's collision-free placement replaces only
 * the POSITION of the rectangle (world -> screen); the size stays measured so
 * the text always fits its pill. Manual edges carry no router label rectangle
 * and keep the legacy placement.
 */
export function edgeLabelRect(
  edge: Pick<RenderEdge, 'label' | 'routed'>,
  path: EdgePath,
  viewport: Viewport,
  measure: EdgeLabelMeasure,
  nodes?: Iterable<RenderNode>,
): EdgeLabelRect {
  const scale = viewport.scale;
  const labelH = 16 * scale;
  const text = edge.label ?? '';
  const labelW = text.length > 0 ? measure(text, scale) + 8 * scale : EMPTY_LABEL_WIDTH_PX * scale;
  const routed = edge.routed;
  if (routed?.labelRect && text.length > 0) {
    const center = worldToScreen(
      viewport,
      routed.labelRect.x + routed.labelRect.w / 2,
      routed.labelRect.y + routed.labelRect.h / 2,
    );
    return { x: center.x - labelW / 2, y: center.y - labelH / 2, w: labelW, h: labelH };
  }
  let midX = path.labelX;
  let midY = path.labelY;
  if (text.length > 0 && nodes) {
    const pad = 4 * scale;
    for (const n of nodes) {
      const nx = n.x * scale + viewport.offsetX;
      const ny = n.y * scale + viewport.offsetY;
      const nw = (n.width ?? 180) * scale;
      const nh = (n.type === 'GROUPING' ? Math.min(n.height ?? 80, GROUPING_HEADER_BAND_H) : (n.height ?? 80)) * scale;
      const lx = midX - labelW / 2;
      const ly = midY - labelH / 2;
      const overlaps =
        lx < nx + nw + pad &&
        lx + labelW > nx - pad &&
        ly < ny + nh + pad &&
        ly + labelH > ny - pad;
      if (!overlaps) continue;
      const nodeCy = ny + nh / 2;
      midY = midY <= nodeCy ? ny - labelH / 2 - 6 * scale : ny + nh + labelH / 2 + 6 * scale;
    }
  }
  return { x: midX - labelW / 2, y: midY - labelH / 2, w: labelW, h: labelH };
}

/** True when edge labels are drawn at this zoom (level of detail gate). */
export function edgeLabelsVisibleAt(viewport: Viewport): boolean {
  return 10 * viewport.scale >= MIN_LABEL_PX;
}
