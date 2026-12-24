// SPDX-License-Identifier: AGPL-3.0-only
import type { NodeKind } from '@linked-workspace/arch-core';

import * as cylinder from './cylinder.js';
import * as document from './document.js';
import * as hexagon from './hexagon.js';
import * as pipe from './pipe.js';
import * as rect from './rect.js';
import * as userAvatar from './user-avatar.js';

export type ShapePathFn = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
) => void;

export type ShapeDecorateFn = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  strokeColor: string,
  lineWidth: number,
  fillColor?: string,
) => void;

export type Shape = {
  pathOutline: ShapePathFn;
  /** Inner detail strokes drawn after fill+stroke (e.g. cylinder lid, fold corner). */
  decorate?: ShapeDecorateFn;
};

export const SHAPES: Record<NodeKind, Shape> = {
  rect: { pathOutline: rect.pathOutline },
  cylinder: { pathOutline: cylinder.pathOutline, decorate: cylinder.decorate },
  hexagon: { pathOutline: hexagon.pathOutline },
  document: { pathOutline: document.pathOutline, decorate: document.decorate },
  user_avatar: { pathOutline: userAvatar.pathOutline, decorate: userAvatar.decorate },
  pipe: { pathOutline: pipe.pathOutline },
};

/**
 * Draw a node body: dark fill + outline stroke + optional selection glow + decorate.
 * Caller is responsible for `ctx.save() / ctx.restore()` and the title/icon overlays.
 */
export function drawShapeCtx(
  ctx: CanvasRenderingContext2D,
  kind: NodeKind,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    square?: boolean;
    scale: number;
    fillStyle: string;
    strokeStyle: string;
    lineWidth: number;
    selectionGlow?: { color: string; blur: number };
    shadow?: { color: string; blur: number; offsetY: number };
  },
): void {
  const shape = SHAPES[kind] ?? SHAPES.rect;

  if (opts.shadow) {
    ctx.shadowColor = opts.shadow.color;
    ctx.shadowBlur = opts.shadow.blur;
    ctx.shadowOffsetY = opts.shadow.offsetY;
  }
  ctx.fillStyle = opts.fillStyle;
  ctx.beginPath();
  if (opts.square && kind === 'rect') ctx.rect(opts.x, opts.y, opts.w, opts.h);
  else shape.pathOutline(ctx, opts.x, opts.y, opts.w, opts.h, opts.scale);
  ctx.fill();
  if (opts.shadow) {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  ctx.strokeStyle = opts.strokeStyle;
  ctx.lineWidth = opts.lineWidth;
  ctx.stroke();

  if (opts.selectionGlow) {
    ctx.shadowColor = opts.selectionGlow.color;
    ctx.shadowBlur = opts.selectionGlow.blur;
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
  }

  if (shape.decorate) {
    shape.decorate(ctx, opts.x, opts.y, opts.w, opts.h, opts.scale, opts.strokeStyle, opts.lineWidth, opts.fillStyle);
  }
}
