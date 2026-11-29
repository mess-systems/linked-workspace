// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramNode } from '../schema/diagram-spec.js';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';

export type ConnectPortSide = 'n' | 's' | 'e' | 'w';
export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

export type NodeWorldRect = { x: number; y: number; w: number; h: number };

/** World gap from the east edge to the quick-add button center. */
export const QUICK_ADD_GAP = 30;
/** World gap from the east edge to the ghost/new-node origin. */
export const QUICK_ADD_NODE_GAP = 48;

export function nodeWorldRect(node: DiagramNode): NodeWorldRect {
  return {
    x: node.x,
    y: node.y,
    w: node.width ?? NODE_WIDTH,
    h: node.height ?? NODE_HEIGHT,
  };
}

function hitRadiusWorld(viewportScale: number, px: number, minWorld: number): number {
  return Math.max(px / viewportScale, minWorld);
}

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function connectPortCentersWorld(
  node: DiagramNode,
): Record<ConnectPortSide, { x: number; y: number }> {
  const { x, y, w, h } = nodeWorldRect(node);
  return {
    n: { x: x + w / 2, y },
    s: { x: x + w / 2, y: y + h },
    w: { x, y: y + h / 2 },
    e: { x: x + w, y: y + h / 2 },
  };
}

export function resizeCornerCentersWorld(
  node: DiagramNode,
): Record<ResizeCorner, { x: number; y: number }> {
  const { x, y, w, h } = nodeWorldRect(node);
  return {
    nw: { x, y },
    ne: { x: x + w, y },
    sw: { x, y: y + h },
    se: { x: x + w, y: y + h },
  };
}

export function quickAddCenterWorld(node: DiagramNode): { x: number; y: number } {
  const { x, y, w, h } = nodeWorldRect(node);
  return { x: x + w + QUICK_ADD_GAP, y: y + h / 2 };
}

export function quickAddNodeOriginWorld(node: DiagramNode): { x: number; y: number } {
  const { x, y, w } = nodeWorldRect(node);
  return { x: x + w + QUICK_ADD_NODE_GAP, y };
}

export function hitTestConnectPortAtWorld(
  node: DiagramNode,
  worldX: number,
  worldY: number,
  viewportScale: number,
): ConnectPortSide | null {
  const r = hitRadiusWorld(viewportScale, 12, 8);
  const r2 = r * r;
  const ports = connectPortCentersWorld(node);
  let best: ConnectPortSide | null = null;
  let bestD = r2;
  for (const side of ['n', 's', 'e', 'w'] as const) {
    const p = ports[side];
    const d = dist2(worldX, worldY, p.x, p.y);
    if (d <= bestD) {
      bestD = d;
      best = side;
    }
  }
  return best;
}

export function hitTestQuickAddAtWorld(
  node: DiagramNode,
  worldX: number,
  worldY: number,
  viewportScale: number,
): boolean {
  const r = hitRadiusWorld(viewportScale, 16, 10);
  const c = quickAddCenterWorld(node);
  return dist2(worldX, worldY, c.x, c.y) <= r * r;
}

export function hitTestResizeCornerAtWorld(
  node: DiagramNode,
  worldX: number,
  worldY: number,
  viewportScale: number,
): ResizeCorner | null {
  const r = hitRadiusWorld(viewportScale, 10, 6);
  const r2 = r * r;
  const corners = resizeCornerCentersWorld(node);
  let best: ResizeCorner | null = null;
  let bestD = r2;
  for (const corner of ['nw', 'ne', 'sw', 'se'] as const) {
    const p = corners[corner];
    const d = dist2(worldX, worldY, p.x, p.y);
    if (d <= bestD) {
      bestD = d;
      best = corner;
    }
  }
  return best;
}
