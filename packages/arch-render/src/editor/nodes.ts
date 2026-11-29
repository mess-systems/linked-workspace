// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchElementType } from '../schema/arch-types.js';
import {
  ARCH_ELEMENT_SEMANTICS,
  DEFAULT_ASPECT_PRESENTATION,
  aspectForElementType,
} from '../schema/arch-types.js';
import type { DiagramNode } from '../schema/diagram-spec.js';
import { DEFAULT_FONT, NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { drawIcon } from './icons.js';
import { isOffscreen, type DrawLod } from './lod.js';
import { drawShapeCtx } from './shapes/index.js';
import type { Viewport } from './viewport.js';
import { worldToScreen } from './viewport.js';

const FALLBACK_TYPE: ArchElementType = 'APPLICATION_COMPONENT';

function elementTypeOrFallback(node: DiagramNode): ArchElementType {
  return ARCH_ELEMENT_SEMANTICS[node.type as ArchElementType]
    ? (node.type as ArchElementType)
    : FALLBACK_TYPE;
}

export function drawNode(
  ctx: CanvasRenderingContext2D,
  node: DiagramNode,
  viewport: Viewport,
  isSelected: boolean,
  lod: DrawLod = 'full',
): void {
  const archType = elementTypeOrFallback(node);
  const aspect = aspectForElementType(archType);
  const aspectDefaults = DEFAULT_ASPECT_PRESENTATION[aspect];

  const pos = worldToScreen(viewport, node.x, node.y);
  const w = (node.width ?? NODE_WIDTH) * viewport.scale;
  const h = (node.height ?? NODE_HEIGHT) * viewport.scale;
  const cw = ctx.canvas?.width || Number.POSITIVE_INFINITY;
  const ch = ctx.canvas?.height || Number.POSITIVE_INFINITY;
  if (isOffscreen(pos.x, pos.y, w, h, cw, ch)) return;

  const kind = node.kind ?? aspectDefaults.kind;
  const visualColor = node.strokeColor ?? aspectDefaults.stroke;
  const bodyFill = node.bodyFill ?? aspectDefaults.fill;
  const strokeColor = isSelected ? '#ffffff' : visualColor;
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
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = Math.max(1.5, 1.5 * viewport.scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (layerVis === 'ghost') {
      ctx.globalAlpha = 0.58;
      ctx.font = `600 ${12 * viewport.scale}px ${DEFAULT_FONT}`;
      ctx.fillStyle = 'rgba(241,245,249,0.92)';
      const t = (node.title ?? '').trim().length > 0 ? node.title : ' ';
      ctx.fillText(t, pos.x + 22 * viewport.scale, pos.y + 18 * viewport.scale);
    } else {
      ctx.font = `600 ${12 * viewport.scale}px ${DEFAULT_FONT}`;
      ctx.fillStyle = '#f1f5f9';
      ctx.fillText(node.title, pos.x + 22 * viewport.scale, pos.y + 18 * viewport.scale);
    }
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
    shadow:
      lod === 'full'
        ? {
            color: 'rgba(0,0,0,0.5)',
            blur: 8 * viewport.scale,
            offsetY: 4 * viewport.scale,
          }
        : undefined,
    selectionGlow: isSelected
      ? { color: '#ffffff33', blur: 12 * viewport.scale }
      : undefined,
  });

  if (dashForDeprecated && typeof ctx.setLineDash === 'function') {
    ctx.setLineDash(prevDash ?? []);
  }

  if (layerVis === 'ghost') {
    ctx.globalAlpha = 0.55;
    ctx.font = `bold ${titlePx}px ${DEFAULT_FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(node.title || ' ', pos.x + 12 * viewport.scale, pos.y + 24 * viewport.scale);

    ctx.font = `${subPx}px ${DEFAULT_FONT}`;
    ctx.fillStyle = 'rgba(148,163,184,0.92)';
    ctx.fillText(node.subtitle ?? '', pos.x + 12 * viewport.scale, pos.y + 42 * viewport.scale);
  } else {
    ctx.font = `bold ${titlePx}px ${DEFAULT_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(node.title, pos.x + 12 * viewport.scale, pos.y + 24 * viewport.scale);

    ctx.font = `${subPx}px ${DEFAULT_FONT}`;
    ctx.fillStyle = '#6b7280';
    ctx.fillText(node.subtitle, pos.x + 12 * viewport.scale, pos.y + 42 * viewport.scale);

    const propCount = node.properties ? Object.keys(node.properties).length : 0;
    if (lod === 'full' && propCount > 0) {
      ctx.font = `${9 * viewport.scale}px ${DEFAULT_FONT}`;
      ctx.fillStyle = '#22c55e';
      ctx.fillText(`props: ${propCount}`, pos.x + 12 * viewport.scale, pos.y + 56 * viewport.scale);
    }
  }

  if (layerVis === 'deprecated') {
    ctx.strokeStyle = 'rgba(248,113,113,0.9)';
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
