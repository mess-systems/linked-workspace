// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchElementType } from '@linked-workspace/arch-core';
import {
  ARCH_ELEMENT_SEMANTICS,
  DEFAULT_ASPECT_PRESENTATION,
  aspectForElementType,
} from '@linked-workspace/arch-core';
import type { RenderNode } from '@linked-workspace/arch-core';
import { DEFAULT_FONT, NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { drawIcon } from './icons.js';
import { isOffscreen, type DrawLod } from './lod.js';
import { drawShapeCtx } from './shapes/index.js';
import { layoutWrappedText } from './text-layout.js';
import { getCanvasTheme } from './theme.js';
import type { Viewport } from './viewport.js';
import { worldToScreen } from './viewport.js';

const FALLBACK_TYPE: ArchElementType = 'APPLICATION_COMPONENT';

function elementTypeOrFallback(node: RenderNode): ArchElementType {
  return ARCH_ELEMENT_SEMANTICS[node.type as ArchElementType]
    ? (node.type as ArchElementType)
    : FALLBACK_TYPE;
}

function normHex(c: string): string {
  return c.trim().toLowerCase();
}

/**
 * Stock aspect presentation fills/strokes are light-theme defaults baked into
 * the diagram model. Treat them as themeable so dark canvas uses layer tokens.
 */
function resolveThemedFill(
  nodeFill: string | undefined,
  aspect: ReturnType<typeof aspectForElementType>,
  layerFill: string,
): string {
  if (!nodeFill) return layerFill;
  const def = DEFAULT_ASPECT_PRESENTATION[aspect].fill;
  if (normHex(nodeFill) === normHex(def) || normHex(nodeFill) === '#ffffff' || normHex(nodeFill) === '#fff') {
    return layerFill;
  }
  return nodeFill;
}

function resolveThemedStroke(
  nodeStroke: string | undefined,
  aspect: ReturnType<typeof aspectForElementType>,
  layerStroke: string,
): string {
  if (!nodeStroke) return layerStroke;
  const def = DEFAULT_ASPECT_PRESENTATION[aspect].stroke;
  if (normHex(nodeStroke) === normHex(def)) return layerStroke;
  return nodeStroke;
}

function drawNodeText(
  ctx: CanvasRenderingContext2D,
  node: RenderNode,
  pos: { x: number; y: number },
  w: number,
  h: number,
  viewport: Viewport,
  titlePx: number,
  subPx: number,
  titleColor: string,
  subColor: string,
  includeProps: boolean,
): void {
  const padX = 12 * viewport.scale;
  const padTop = 24 * viewport.scale;
  const maxTextW = Math.max(8, w - padX * 2);
  const titleLineH = titlePx * 1.25;
  const subLineH = subPx * 1.3;
  const bottomPad = 8 * viewport.scale;
  const propsReserve = includeProps && node.properties && Object.keys(node.properties).length > 0
    ? 14 * viewport.scale
    : 0;

  ctx.font = `bold ${titlePx}px ${DEFAULT_FONT}`;
  ctx.fillStyle = titleColor;
  const titleMaxLines = 2;
  const titleLayout = layoutWrappedText(
    ctx,
    node.title || ' ',
    maxTextW,
    titleMaxLines,
    titlePx * 0.55,
  );
  let y = pos.y + padTop;
  for (const line of titleLayout.lines) {
    ctx.fillText(line, pos.x + padX, y);
    y += titleLineH;
  }

  const subtitle = (node.subtitle ?? '').trim();
  if (subtitle) {
    const remaining = pos.y + h - bottomPad - propsReserve - y;
    const maxSubLines = Math.max(1, Math.floor(remaining / subLineH));
    ctx.font = `${subPx}px ${DEFAULT_FONT}`;
    ctx.fillStyle = subColor;
    const subLayout = layoutWrappedText(ctx, subtitle, maxTextW, maxSubLines, subPx * 0.55);
    for (const line of subLayout.lines) {
      if (y + subLineH * 0.35 > pos.y + h - bottomPad - propsReserve) break;
      ctx.fillText(line, pos.x + padX, y);
      y += subLineH;
    }
  }

  if (includeProps) {
    const propCount = node.properties ? Object.keys(node.properties).length : 0;
    if (propCount > 0) {
      ctx.font = `${9 * viewport.scale}px ${DEFAULT_FONT}`;
      ctx.fillStyle = getCanvasTheme().ok;
      ctx.fillText(`props: ${propCount}`, pos.x + padX, pos.y + h - 10 * viewport.scale);
    }
  }
}

export function drawNode(
  ctx: CanvasRenderingContext2D,
  node: RenderNode,
  viewport: Viewport,
  isSelected: boolean,
  lod: DrawLod = 'full',
): void {
  const theme = getCanvasTheme();
  const archType = elementTypeOrFallback(node);
  const aspect = aspectForElementType(archType);
  const aspectDefaults = DEFAULT_ASPECT_PRESENTATION[aspect];
  const layer = theme.layer[aspect];

  const pos = worldToScreen(viewport, node.x, node.y);
  const w = (node.width ?? NODE_WIDTH) * viewport.scale;
  const h = (node.height ?? NODE_HEIGHT) * viewport.scale;
  const cw = ctx.canvas?.width || Number.POSITIVE_INFINITY;
  const ch = ctx.canvas?.height || Number.POSITIVE_INFINITY;
  if (isOffscreen(pos.x, pos.y, w, h, cw, ch)) return;

  const kind = node.kind ?? aspectDefaults.kind;
  const visualColor = resolveThemedStroke(node.strokeColor, aspect, layer.stroke);
  const bodyFill = resolveThemedFill(node.bodyFill, aspect, layer.fill);
  const strokeColor = isSelected ? theme.selection : visualColor;
  const lineWidth = (isSelected ? 2.5 : 1.5) * viewport.scale;
  const titlePx = (node.fontSize ?? 13) * viewport.scale;
  const subPx = Math.max(9, (node.fontSize ?? 13) - 2) * viewport.scale;

  ctx.save();

  if (lod === 'simple') {
    ctx.fillStyle = bodyFill;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1, 1.2 * viewport.scale);
    ctx.fillRect(pos.x, pos.y, w, h);
    ctx.strokeRect(pos.x, pos.y, w, h);
    ctx.restore();
    return;
  }

  /** Movable frame composite — flat underlay, dashed border (solid when collapsed), no drop shadow. */
  if (node.type === 'GROUPING') {
    const layerVis = node.timeLayerVisual;
    if (layerVis === 'ghost') ctx.globalAlpha = 0.24;
    else if (layerVis === 'muted') ctx.globalAlpha = 0.42;
    else if (layerVis === 'deprecated') ctx.globalAlpha = 0.78;
    const collapsed = node.collapsed === true;
    const r = Math.min(14 * viewport.scale, w / 4, h / 4);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(pos.x, pos.y, w, h, r);
    } else {
      ctx.rect(pos.x, pos.y, w, h);
    }
    ctx.fillStyle = bodyFill;
    ctx.fill();
    if (collapsed) {
      ctx.setLineDash([]);
      ctx.lineWidth = lineWidth * 1.15;
    } else {
      ctx.setLineDash([7 * viewport.scale, 5 * viewport.scale]);
    }
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
    ctx.setLineDash([]);
    const chevX = pos.x + 10 * viewport.scale;
    const chevY = pos.y + 12 * viewport.scale;
    const chevS = 5 * viewport.scale;
    ctx.beginPath();
    if (collapsed) {
      ctx.moveTo(chevX - chevS, chevY - chevS * 0.35);
      ctx.lineTo(chevX, chevY + chevS * 0.65);
      ctx.lineTo(chevX + chevS, chevY - chevS * 0.35);
    } else {
      ctx.moveTo(chevX - chevS * 0.35, chevY - chevS);
      ctx.lineTo(chevX + chevS * 0.65, chevY);
      ctx.lineTo(chevX - chevS * 0.35, chevY + chevS);
    }
    ctx.strokeStyle = theme.labelOnNode;
    ctx.lineWidth = Math.max(1.5, 1.5 * viewport.scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.font = `600 ${12 * viewport.scale}px ${DEFAULT_FONT}`;
    ctx.fillStyle = theme.labelOnNode;
    const t = (node.title ?? '').trim().length > 0 ? node.title : ' ';
    const maxW = Math.max(8, w - 30 * viewport.scale);
    const layout = layoutWrappedText(ctx, t, maxW, 1, 12 * viewport.scale * 0.55);
    ctx.fillText(layout.lines[0] ?? t, pos.x + 22 * viewport.scale, pos.y + 18 * viewport.scale);
    ctx.restore();
    return;
  }
  const layerVis = node.timeLayerVisual;
  if (layerVis === 'ghost') {
    ctx.globalAlpha = 0.24;
  } else if (layerVis === 'muted') {
    ctx.globalAlpha = 0.42;
  } else if (layerVis === 'deprecated') {
    ctx.globalAlpha = 0.78;
  }

  const dashForDeprecated =
    layerVis === 'deprecated' && typeof ctx.setLineDash === 'function'
      ? ([5 * viewport.scale, 4 * viewport.scale] as number[])
      : null;
  const prevDash = dashForDeprecated && typeof ctx.getLineDash === 'function' ? ctx.getLineDash() : undefined;
  if (dashForDeprecated) {
    ctx.setLineDash(dashForDeprecated);
  }

  drawShapeCtx(ctx, kind, {
    x: pos.x,
    y: pos.y,
    w,
    h,
    scale: viewport.scale,
    fillStyle: bodyFill,
    strokeStyle: strokeColor,
    lineWidth,
  });

  if (dashForDeprecated && typeof ctx.setLineDash === 'function') {
    ctx.setLineDash(prevDash ?? []);
  }

  if (layerVis === 'ghost') {
    ctx.globalAlpha = 0.55;
  }

  drawNodeText(
    ctx,
    node,
    pos,
    w,
    h,
    viewport,
    titlePx,
    subPx,
    theme.labelOnNode,
    theme.labelMuted,
    lod === 'full' && layerVis !== 'ghost',
  );

  if (layerVis === 'deprecated') {
    ctx.strokeStyle = theme.danger;
    ctx.lineWidth = 1.2 * viewport.scale;
    ctx.beginPath();
    ctx.moveTo(pos.x + 8 * viewport.scale, pos.y + h / 2);
    ctx.lineTo(pos.x + w - 8 * viewport.scale, pos.y + h / 2);
    ctx.stroke();
  }

  const icon = node.decorativeIcon ?? null;
  if (lod === 'full' && icon) {
    if (layerVis === 'ghost') ctx.globalAlpha = 0.34;
    const iconX = pos.x + w - 20 * viewport.scale;
    const iconY = pos.y + 18 * viewport.scale;
    drawIcon(ctx, icon, iconX, iconY, visualColor, 10 * viewport.scale);
  }

  ctx.restore();
}
