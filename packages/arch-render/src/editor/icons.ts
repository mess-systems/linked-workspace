// SPDX-License-Identifier: AGPL-3.0-only
import type { NodeIcon } from './constants.js';
import { pathEllipse } from './ellipse.js';
import { pathRoundRect } from './round-rect.js';

function drawHexagon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    const px = x + size * Math.cos(angle);
    const py = y + size * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
}

function drawCylinder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const rx = w / 2;
  const ry = 8;
  ctx.beginPath();
  pathEllipse(ctx, x, y - h / 2 + ry, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - rx, y - h / 2 + ry);
  ctx.lineTo(x - rx, y + h / 2 - ry);
  ctx.lineTo(x + rx, y + h / 2 - ry);
  ctx.lineTo(x + rx, y - h / 2 + ry);
  ctx.stroke();
  ctx.beginPath();
  pathEllipse(ctx, x, y + h / 2 - ry, rx, ry, 0, 0, Math.PI);
  ctx.stroke();
}

function drawStack(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  const h = 4;
  const gap = 6;
  for (let i = 0; i < 3; i++) {
    const ly = y + (i - 1) * (h + gap);
    ctx.beginPath();
    pathRoundRect(ctx, x - w / 2, ly, w, h, 2);
    ctx.stroke();
  }
}

function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size, y);
  ctx.closePath();
  ctx.stroke();
}

function drawLightning(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x + size * 0.3, y - size);
  ctx.lineTo(x - size * 0.3, y);
  ctx.lineTo(x + size * 0.1, y);
  ctx.lineTo(x - size * 0.3, y + size);
  ctx.lineTo(x + size * 0.3, y);
  ctx.lineTo(x - size * 0.1, y);
  ctx.closePath();
  ctx.stroke();
}

function drawMonitor(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const w = size * 1.4;
  const h = size;
  ctx.beginPath();
  pathRoundRect(ctx, x - w / 2, y - h / 2, w, h, 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - size * 0.3, y + h / 2);
  ctx.lineTo(x, y + h / 2 + size * 0.3);
  ctx.lineTo(x + size * 0.3, y + h / 2);
  ctx.stroke();
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const w = size * 1.6;
  const h = size;
  ctx.beginPath();
  ctx.arc(x - w * 0.25, y, h * 0.4, 0, Math.PI * 2);
  ctx.arc(x + w * 0.1, y - h * 0.1, h * 0.5, 0, Math.PI * 2);
  ctx.arc(x + w * 0.35, y, h * 0.45, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawIcon(
  ctx: CanvasRenderingContext2D,
  type: NodeIcon,
  x: number,
  y: number,
  color: string,
  size = 10,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (type) {
    case 'hexagon':
      drawHexagon(ctx, x, y, size);
      break;
    case 'cylinder':
      drawCylinder(ctx, x, y, size * 1.6, size * 1.4);
      break;
    case 'stack':
      drawStack(ctx, x, y, size * 1.2);
      break;
    case 'diamond':
      drawDiamond(ctx, x, y, size);
      break;
    case 'lightning':
      drawLightning(ctx, x, y, size);
      break;
    case 'monitor':
      drawMonitor(ctx, x, y, size);
      break;
    case 'cloud':
      drawCloud(ctx, x, y, size);
      break;
  }
}
