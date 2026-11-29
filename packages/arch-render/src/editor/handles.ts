// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramNode } from '../schema/diagram-spec.js';
import type { ConnectPortSide } from './selection-chrome.js';
import { nodeWorldRect } from './selection-chrome.js';

export type HandleSide = ConnectPortSide;

export type HandleDef = {
  id: string;
  side: HandleSide;
  /** 0..1 along the side from left (n/s) or top (e/w). */
  t: number;
};

const CARDINAL: HandleDef[] = [
  { id: 'n', side: 'n', t: 0.5 },
  { id: 'e', side: 'e', t: 0.5 },
  { id: 's', side: 's', t: 0.5 },
  { id: 'w', side: 'w', t: 0.5 },
];

const DATASTORE_EXTRA: HandleDef[] = [
  { id: 'control', side: 'n', t: 0.72 },
  { id: 'data', side: 's', t: 0.72 },
];

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function hitRadiusWorld(viewportScale: number, screenPx: number, maxWorld: number): number {
  return Math.min(screenPx / Math.max(viewportScale, 0.001), maxWorld);
}

export function isDatastoreLike(node: DiagramNode): boolean {
  if (node.kind === 'cylinder') return true;
  return node.type === 'DATABASE' || node.type === 'CACHE';
}

/** Named connection points for a node (cardinal midpoints plus type-specific extras). */
export function handlesForNode(node: DiagramNode): HandleDef[] {
  return isDatastoreLike(node) ? [...CARDINAL, ...DATASTORE_EXTRA] : CARDINAL;
}

export function handleDefFor(node: DiagramNode, handleId: string | undefined): HandleDef | null {
  if (!handleId) return null;
  return handlesForNode(node).find((h) => h.id === handleId) ?? null;
}

export function handleWorldPoint(node: DiagramNode, handleId: string): { x: number; y: number } {
  const def = handleDefFor(node, handleId);
  if (def) return handleWorldPointFromDef(node, def);
  const cardinal: HandleDef | undefined = CARDINAL.find((h) => h.id === handleId);
  if (cardinal) return handleWorldPointFromDef(node, cardinal);
  return handleWorldPointFromDef(node, CARDINAL[1]!);
}

export function handleWorldPointFromDef(node: DiagramNode, def: HandleDef): { x: number; y: number } {
  const { x, y, w, h } = nodeWorldRect(node);
  const t = Math.min(1, Math.max(0, def.t));
  switch (def.side) {
    case 'n':
      return { x: x + w * t, y };
    case 's':
      return { x: x + w * t, y: y + h };
    case 'w':
      return { x, y: y + h * t };
    case 'e':
      return { x: x + w, y: y + h * t };
  }
}

function nodeCenter(node: DiagramNode): { x: number; y: number } {
  const { x, y, w, h } = nodeWorldRect(node);
  return { x: x + w / 2, y: y + h / 2 };
}

/** Cardinal handle pair for the dominant axis between two nodes. */
export function facingHandleIds(
  source: DiagramNode,
  target: DiagramNode,
): { sourceHandle: HandleSide; targetHandle: HandleSide } {
  const sc = nodeCenter(source);
  const tc = nodeCenter(target);
  const dx = tc.x - sc.x;
  const dy = tc.y - sc.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { sourceHandle: 'e', targetHandle: 'w' }
      : { sourceHandle: 'w', targetHandle: 'e' };
  }
  return dy >= 0
    ? { sourceHandle: 's', targetHandle: 'n' }
    : { sourceHandle: 'n', targetHandle: 's' };
}

export function resolvedHandleId(
  node: DiagramNode,
  handleId: string | undefined,
  fallback: HandleSide,
): string {
  if (handleId && handleDefFor(node, handleId)) return handleId;
  return fallback;
}

export function hitTestHandleAtWorld(
  node: DiagramNode,
  worldX: number,
  worldY: number,
  viewportScale: number,
): string | null {
  const r = hitRadiusWorld(viewportScale, 10, 14);
  const { x, y, w, h } = nodeWorldRect(node);
  const pad = r;
  const inBody =
    worldX > x + pad && worldX < x + w - pad && worldY > y + pad && worldY < y + h - pad;
  if (inBody) return null;
  const r2 = r * r;
  let best: string | null = null;
  let bestD = r2;
  for (const def of handlesForNode(node)) {
    const p = handleWorldPointFromDef(node, def);
    const d = dist2(worldX, worldY, p.x, p.y);
    if (d <= bestD) {
      bestD = d;
      best = def.id;
    }
  }
  return best;
}

/** Side of a handle id, or null if unknown. */
export function handleSideOf(node: DiagramNode, handleId: string | undefined): HandleSide | null {
  const def = handleDefFor(node, handleId);
  return def?.side ?? null;
}
