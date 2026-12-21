// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderNode } from '@linked-workspace/arch-core';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { facingHandleIds, handleWorldPoint, hitTestHandleAtWorld } from './handles.js';
import { getNodeCenter } from './viewport.js';

/** Point on the node boundary nearest to `towards` (ray from the node center). */
export function nearestSidePoint(
  node: RenderNode,
  towards: { x: number; y: number },
): { x: number; y: number } {
  const c = getNodeCenter(node);
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  const hw = (node.width ?? NODE_WIDTH) / 2;
  const hh = (node.height ?? NODE_HEIGHT) / 2;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return { x: c.x + hw, y: c.y };
  const tx = Math.abs(dx) < 1e-6 ? Number.POSITIVE_INFINITY : hw / Math.abs(dx);
  const ty = Math.abs(dy) < 1e-6 ? Number.POSITIVE_INFINITY : hh / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/**
 * lw-chg-032 P3 (design C.4): world-space endpoints of the connect preview.
 * Start: the used port when `sourceHandle` is set, otherwise the nearest side
 * point of the source. End: the cursor, snapped to the target port while
 * hovering a target element (the handle under the cursor, else the facing side).
 */
export function connectPreviewEndpoints(
  source: RenderNode,
  endWorld: { x: number; y: number },
  sourceHandle: string | null,
  hoverTarget: RenderNode | null,
  viewportScale: number,
): { start: { x: number; y: number }; end: { x: number; y: number } } {
  const start = sourceHandle
    ? handleWorldPoint(source, sourceHandle)
    : nearestSidePoint(source, endWorld);
  let end = endWorld;
  if (hoverTarget && hoverTarget.id !== source.id) {
    const hid = hitTestHandleAtWorld(hoverTarget, endWorld.x, endWorld.y, viewportScale);
    const facing = facingHandleIds(source, hoverTarget);
    const port = handleWorldPoint(hoverTarget, hid ?? facing.targetHandle);
    end = { x: port.x, y: port.y };
  }
  return { start, end };
}
