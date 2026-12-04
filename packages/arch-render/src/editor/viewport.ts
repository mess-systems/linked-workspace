// SPDX-License-Identifier: AGPL-3.0-only
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import type { RenderNode } from '@linked-workspace/arch-core';

export type Viewport = {
  offsetX: number;
  offsetY: number;
  scale: number;
};

export function worldToScreen(
  viewport: Viewport,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: x * viewport.scale + viewport.offsetX,
    y: y * viewport.scale + viewport.offsetY,
  };
}

export function screenToWorld(
  viewport: Viewport,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: (x - viewport.offsetX) / viewport.scale,
    y: (y - viewport.offsetY) / viewport.scale,
  };
}

export function getNodeCenter(node: RenderNode): { x: number; y: number } {
  const w = node.width ?? NODE_WIDTH;
  const h = node.height ?? NODE_HEIGHT;
  return { x: node.x + w / 2, y: node.y + h / 2 };
}
