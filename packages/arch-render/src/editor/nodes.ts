// SPDX-License-Identifier: AGPL-3.0-only
import type { ArchElementType } from '@linked-workspace/arch-core';
import {
  ARCH_ELEMENT_SEMANTICS,
  DEFAULT_ASPECT_PRESENTATION,
  aspectForElementType,
} from '@linked-workspace/arch-core';
import type { RenderNode } from '@linked-workspace/arch-core';
import { MIN_LABEL_PX, NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { FONT_MONO, FONT_SANS } from './fonts.js';
import { alignToDevicePx, cssCanvasSize, deviceBorderWidth, devicePixelRatioOf, halfDeviceOffset } from './device-pixel.js';
import { drawIcon } from './icons.js';
import { resolvePackIcon } from '@linked-workspace/arch-core';
import type { PackIconContext } from './icon-packs.js';
import { isOffscreen, type DrawLod } from './lod.js';
import { drawShapeCtx } from './shapes/index.js';
import { layoutWrappedText } from './text-layout.js';
import type { ResolvedPresentation } from './theme.js';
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

export type TextArea = { x: number; y: number; w: number; h: number };

/**
 * lw-chg-003 (AC-10): reserved text areas of a node - title on top, subtitle
 * in what remains, property line in a strip at the bottom. The three areas
 * never intersect; text that does not fit is ellipsized inside its area.
 */
export function nodeTextAreas(
  pos: { x: number; y: number },
  w: number,
  h: number,
  viewport: Viewport,
  titlePx: number,
  subPx: number,
  includeProps: boolean,
  hasProps: boolean,
): { title: TextArea; subtitle: TextArea; props: TextArea } {
  const padX = 12 * viewport.scale;
  const padTop = 24 * viewport.scale;
  const bottomPad = 8 * viewport.scale;
  // lw-chg-033 P2/C4: props line removed (maintainer decision, issue #125).
  // Properties remain inspectable in the Inspector panel.
  const propsStripH = 0;
  const titleNeedsH = padTop + titlePx * 1.25 + bottomPad;
  const propsReserve = 0;
  const maxTextW = Math.max(8, w - padX * 2);
  const textBottom = pos.y + h - bottomPad - propsReserve;
  const titleH = Math.min(2 * titlePx * 1.25, Math.max(0, textBottom - (pos.y + padTop)));
  const title: TextArea = { x: pos.x + padX, y: pos.y + padTop, w: maxTextW, h: titleH };
  const subtitle: TextArea = {
    x: pos.x + padX,
    y: title.y + titleH,
    w: maxTextW,
    h: Math.max(0, textBottom - (title.y + titleH)),
  };
  const props: TextArea = {
    x: pos.x + padX,
    y: textBottom,
    w: maxTextW,
    h: pos.y + h - bottomPad - textBottom,
  };
  void subPx;
  return { title, subtitle, props };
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
  propsColor: string,
  includeProps: boolean,
): void {
  const dpr = devicePixelRatioOf(ctx);
  // lw-chg-021 AC-5 (F7): the avatar head owns the top of the box; text starts
  // below it, inside the shoulders body, so nothing clips or overlaps the circle.
  const avatar = node.kind === 'user_avatar';
  const padX = avatar ? Math.max(12 * viewport.scale, w * 0.06 + 6 * viewport.scale) : 12 * viewport.scale;
  const padTop = avatar ? h * 0.46 + 10 * viewport.scale : 24 * viewport.scale;
  const maxTextW = Math.max(8, w - padX * 2);
  const titleLineH = titlePx * 1.25;
  const subLineH = subPx * 1.3;
  const bottomPad = 8 * viewport.scale;
  // lw-chg-003 (AC-10): the property line gets a reserved strip at the bottom;
  // title and subtitle areas both end above it and never overlap it.
  // lw-chg-011 (AC-1): title first - when the title line, the paddings and the
  // property line do not all fit, the property line is dropped first; the
  // title is always drawn (truncated per LW-FR-RND-010, never removed).
  const hasProps = includeProps && node.properties !== undefined && Object.keys(node.properties).length > 0;
  // lw-chg-033 P2/C4: props line removed; no reserve needed.
  const propsStripH = 0;
  const titleNeedsH = padTop + titleLineH + bottomPad;
  const propsReserve = 0;
  const textBottom = pos.y + h - bottomPad - propsReserve;

  // AC-9: no canvas text below MIN_LABEL_PX.
  let titleEndY = pos.y + padTop;
  if (titlePx >= MIN_LABEL_PX) {
    ctx.font = `600 ${titlePx}px ${FONT_SANS}`;
    ctx.fillStyle = titleColor;
    const titleMaxLines = 2;
    const titleLayout = layoutWrappedText(
      ctx,
      node.title || ' ',
      maxTextW,
      titleMaxLines,
      titlePx * 0.55,
    );
    let y = alignToDevicePx(pos.y + padTop + titlePx * 0.8, dpr);
    for (const line of titleLayout.lines) {
      if (y - titlePx > textBottom - titleLineH) break;
      ctx.fillText(line, pos.x + padX, y);
      y += titleLineH;
    }
    titleEndY = y;
  }

  const subtitle = (node.subtitle ?? '').trim();
  if (subtitle && subPx >= MIN_LABEL_PX) {
    const remaining = textBottom - titleEndY;
    const maxSubLines = Math.max(1, Math.floor(remaining / subLineH));
    ctx.font = `${subPx}px ${FONT_SANS}`;
    ctx.fillStyle = subColor;
    const subLayout = layoutWrappedText(ctx, subtitle, maxTextW, maxSubLines, subPx * 0.55);
    let y = titleEndY;
    for (const line of subLayout.lines) {
      if (y + subLineH * 0.35 > textBottom) break;
      ctx.fillText(line, pos.x + padX, alignToDevicePx(y, dpr));
      y += subLineH;
    }
  }

  // lw-chg-033 P2/C4: props line removed (maintainer decision, issue #125).
  // Properties remain inspectable in the Inspector panel.
}

export function drawNode(
  ctx: CanvasRenderingContext2D,
  node: RenderNode,
  viewport: Viewport,
  isSelected: boolean,
  pres: ResolvedPresentation,
  lod: DrawLod = 'full',
  packIcons?: PackIconContext,
): void {
  const theme = pres.theme;
  const archType = elementTypeOrFallback(node);
  const aspect = aspectForElementType(archType);
  const aspectDefaults = DEFAULT_ASPECT_PRESENTATION[aspect];
  const layer = theme.layer[aspect];

  const dpr = devicePixelRatioOf(ctx);
  const pos = worldToScreen(viewport, node.x, node.y);
  const w = (node.width ?? NODE_WIDTH) * viewport.scale;
  const h = (node.height ?? NODE_HEIGHT) * viewport.scale;
  // lw-chg-003: align shape edges to whole device pixels.
  pos.x = alignToDevicePx(pos.x, dpr);
  pos.y = alignToDevicePx(pos.y, dpr);
  const css = cssCanvasSize(ctx);
  if (isOffscreen(pos.x, pos.y, w, h, css.width, css.height)) return;

  const kind = node.kind ?? aspectDefaults.kind;
  const visualColor = resolveThemedStroke(node.strokeColor, aspect, layer.stroke);
  const bodyFill = resolveThemedFill(node.bodyFill, aspect, layer.fill);
  const strokeColor = isSelected ? theme.selection : visualColor;
  const lineWidth = deviceBorderWidth((isSelected ? 2.5 : 1.5) * viewport.scale, dpr);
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

  /** Movable frame composite - flat underlay, dashed border (solid when collapsed), no drop shadow. */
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
    const groupLabelPx = 12 * viewport.scale;
    if (groupLabelPx >= MIN_LABEL_PX) {
      ctx.font = `600 ${groupLabelPx}px ${FONT_SANS}`;
      ctx.fillStyle = theme.labelOnNode;
      const t = (node.title ?? '').trim().length > 0 ? node.title : ' ';
      const maxW = Math.max(8, w - 30 * viewport.scale);
      // lw-chg-033 P2/C3: container headers wrap onto up to two lines.
      const layout = layoutWrappedText(ctx, t, maxW, 2, groupLabelPx * 0.55);
      const lineH = groupLabelPx * 1.25;
      let ly = pos.y + 18 * viewport.scale;
      for (const line of layout.lines) {
        ctx.fillText(line, pos.x + 22 * viewport.scale, alignToDevicePx(ly, dpr));
        ly += lineH;
      }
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
    square: !['PROCESS', 'FUNCTION', 'EVENT', 'SERVICE', 'CAPABILITY', 'VALUE_STREAM',
      'COURSE_OF_ACTION', 'WORK_PACKAGE'].includes(node.type ?? ''),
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
    theme.ok,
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
  if (lod === 'full') {
    if (layerVis === 'ghost') ctx.globalAlpha = 0.34;
    // lw-chg-020 AC-2: a matching icon-pack entry wins over the shape/type icon;
    // without a match the fallback below is unchanged (AC-3).
    const hit = packIcons ? resolvePackIcon(node.properties, archType, packIcons.packs) : null;
    if (hit) {
      const img = packIcons!.images.get(hit.imageKey);
      if (img) {
        // Scales with the node, always inside its bounds (AC-2).
        const side = Math.min(Math.min(w, h) * 0.32, 26 * viewport.scale);
        const pad = 6 * viewport.scale;
        ctx.drawImage(img as CanvasImageSource, pos.x + w - pad - side, pos.y + pad, side, side);
      }
    } else if (icon) {
      const iconX = pos.x + w - 20 * viewport.scale;
      const iconY = pos.y + 18 * viewport.scale;
      drawIcon(ctx, icon, iconX, iconY, visualColor, 10 * viewport.scale);
    }
    if (!hit && !icon && archType === 'APPLICATION_COMPONENT' && kind === 'rect' &&
        w >= 32 * viewport.scale && h >= 24 * viewport.scale) {
      // Component notation fits in the header above the title.
      const unit = viewport.scale;
      const x = pos.x + w - 22 * unit;
      const y = pos.y + 5 * unit;
      ctx.strokeStyle = visualColor;
      ctx.fillStyle = bodyFill;
      ctx.lineWidth = 1.25 * unit;
      ctx.strokeRect(x, y, 14 * unit, 14 * unit);
      for (const dy of [3, 8]) {
        ctx.fillRect(x - 3 * unit, y + dy * unit, 6 * unit, 3 * unit);
        ctx.strokeRect(x - 3 * unit, y + dy * unit, 6 * unit, 3 * unit);
      }
    }
    if (layerVis === 'ghost') ctx.globalAlpha = 1;
  }

  ctx.restore();
}
