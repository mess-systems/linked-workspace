// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderEdge, RenderNode } from '@linked-workspace/arch-core';
import { MIN_LABEL_PX } from './constants.js';
import { FONT_MONO } from './fonts.js';
import { cssCanvasSize, devicePixelRatioOf, deviceBorderWidth, alignToDevicePx } from './device-pixel.js';
import { computeEdgePath, edgePathEnd, edgePathEndAngle } from './edge-geometry.js';
import { edgeLabelRect } from './edge-label.js';
import { isRouteStale } from './edge-route.js';
import { resolveFlow, resolveFlowArrowStyle } from './flow.js';
import { isOffscreen, type DrawLod } from './lod.js';
import type { ResolvedPresentation } from './theme.js';
import type { Viewport } from './viewport.js';
import { pathRoundRect } from './round-rect.js';

/** Lightpanda's Canvas 2D may omit `measureText`; keep headless PNG working. */
function measureLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  viewportScale: number,
): TextMetrics {
  if (typeof ctx.measureText === 'function') {
    return ctx.measureText(text);
  }
  const w = Math.max(8 * viewportScale, text.length * 6 * viewportScale);
  return { width: w } as TextMetrics;
}

export function drawEdge(
  ctx: CanvasRenderingContext2D,
  edge: RenderEdge,
  nodeById: Map<string, RenderNode>,
  viewport: Viewport,
  isSelected: boolean,
  pres: ResolvedPresentation,
  lod: DrawLod = 'full',
  offsetPx = 0,
): void {
  const sourceNode = nodeById.get(edge.source);
  const targetNode = nodeById.get(edge.target);
  if (!sourceNode || !targetNode) return;

  const path = computeEdgePath(edge, sourceNode, targetNode, viewport, offsetPx);
  if (!path) return;

  {
    const sx = sourceNode.x * viewport.scale + viewport.offsetX;
    const sy = sourceNode.y * viewport.scale + viewport.offsetY;
    const sw = (sourceNode.width ?? 180) * viewport.scale;
    const sh = (sourceNode.height ?? 80) * viewport.scale;
    const tx = targetNode.x * viewport.scale + viewport.offsetX;
    const ty = targetNode.y * viewport.scale + viewport.offsetY;
    const tw = (targetNode.width ?? 180) * viewport.scale;
    const th = (targetNode.height ?? 80) * viewport.scale;
    const minx = Math.min(sx, tx);
    const miny = Math.min(sy, ty);
    const maxx = Math.max(sx + sw, tx + tw);
    const maxy = Math.max(sy + sh, ty + th);
    const css = cssCanvasSize(ctx);
    if (isOffscreen(minx, miny, maxx - minx, maxy - miny, css.width, css.height, 48)) {
      return;
    }
  }

  ctx.save();
  const layerVis = edge.timeLayerVisual;
  if (layerVis === 'ghost') {
    ctx.globalAlpha = 0.22;
  } else if (layerVis === 'muted') {
    ctx.globalAlpha = 0.42;
  } else if (layerVis === 'deprecated') {
    ctx.globalAlpha = 0.68;
  }

  const theme = pres.theme;
  const flow = resolveFlow({ flow: edge.flow, relationType: edge.relationType });
  const style = resolveFlowArrowStyle(pres, edge.relationType, flow);
  const lineColor = isSelected ? theme.selection : style.color;
  const labelColor = isSelected ? theme.textPrimary : theme.labelMuted;
  const dash =
    layerVis === 'ghost'
      ? [5 * viewport.scale, 6 * viewport.scale]
      : layerVis === 'deprecated'
        ? [6 * viewport.scale, 5 * viewport.scale]
        : style.dash.map((segment) => segment * viewport.scale);

  const previousDash =
    typeof ctx.getLineDash === 'function' ? ctx.getLineDash() : undefined;
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash(dash);
  }
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = style.width * viewport.scale;
  ctx.beginPath();
  const [first, ...rest] = path.points;
  ctx.moveTo(first!.x, first!.y);
  for (const p of rest) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash(previousDash ?? []);
  }

  const stale =
    edge.routingMode === 'manual' &&
    isRouteStale(edge.routeAnchors, sourceNode, targetNode, edge.sourceHandle, edge.targetHandle);
  if (stale && typeof ctx.setLineDash === 'function') {
    ctx.setLineDash([4 * viewport.scale, 4 * viewport.scale]);
    ctx.strokeStyle = theme.flow.async.color;
    ctx.lineWidth = 1.25 * viewport.scale;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    const [first2, ...rest2] = path.points;
    ctx.moveTo(first2!.x, first2!.y);
    for (const p of rest2) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash(previousDash ?? []);
    ctx.globalAlpha = layerVis === 'ghost' ? 0.22 : layerVis === 'muted' ? 0.42 : 1;
  }

  if (lod === 'simple') {
    ctx.restore();
    return;
  }

  const end = edgePathEnd(path);
  const angle = edgePathEndAngle(path);
  const arrowSize = 8 * viewport.scale;
  ctx.fillStyle = lineColor;
  ctx.beginPath();
  ctx.moveTo(end.x, end.y);
  ctx.lineTo(
    end.x - arrowSize * Math.cos(angle - Math.PI / 6),
    end.y - arrowSize * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    end.x - arrowSize * Math.cos(angle + Math.PI / 6),
    end.y - arrowSize * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();

  if (lod === 'full' && layerVis !== 'ghost' && edge.label) {
    const labelPx = 10 * viewport.scale;
    if (labelPx < MIN_LABEL_PX) return;
    ctx.font = `${labelPx}px ${FONT_MONO}`;
    // lw-chg-032 P5 (design D.1): one shared label rectangle for drawing and
    // hit testing; the nudge off node boxes lives inside edgeLabelRect.
    const rect = edgeLabelRect(
      edge,
      path,
      viewport,
      (text, s) => measureLabel(ctx, text, s).width,
      nodeById.values(),
    );
    const metrics = measureLabel(ctx, edge.label, viewport.scale);

    ctx.fillStyle = theme.bgSurface;
    ctx.beginPath();
    pathRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, 4 * viewport.scale);
    ctx.fill();

    ctx.fillStyle = labelColor;
    ctx.fillText(
      edge.label,
      rect.x + rect.w / 2 - metrics.width / 2,
      rect.y + rect.h / 2 + 4 * viewport.scale,
    );
  }

  ctx.restore();
}
