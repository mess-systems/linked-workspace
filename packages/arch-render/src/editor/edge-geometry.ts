// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderEdge, RenderNode } from '@linked-workspace/arch-core';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import {
  facingHandleIds,
  handleSideOf,
  handleWorldPoint,
  type HandleSide,
} from './handles.js';
import type { Viewport } from './viewport.js';
import { worldToScreen } from './viewport.js';

export type EdgePath = {
  kind: 'polyline';
  points: { x: number; y: number }[];
  labelX: number;
  labelY: number;
};

export type EdgePathInput = Pick<
  RenderEdge,
  'routing' | 'sourceHandle' | 'targetHandle' | 'routingMode' | 'waypoints' | 'routed'
>;

const DUPLICATE_STEP_PX = 8;

export function duplicateOffsetPx(index: number, count: number): number {
  if (count <= 1 || index < 0) return 0;
  const sign = index % 2 === 0 ? -1 : 1;
  const mag = Math.ceil((index + 1) / 2) * DUPLICATE_STEP_PX;
  return sign * mag;
}

function corridorKey(
  e: Pick<RenderEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle' | 'routingMode'>,
): string {
  return `${e.source}\0${e.target}\0${e.sourceHandle ?? ''}\0${e.targetHandle ?? ''}`;
}

/** World-px perpendicular/side offset for a duplicate auto-route edge (0 if unique). */
export function duplicateOffsetMap(
  edges: readonly Pick<
    RenderEdge,
    'id' | 'source' | 'target' | 'sourceHandle' | 'targetHandle' | 'routingMode'
  >[],
): Map<string, number> {
  const groups = new Map<string, string[]>();
  for (const e of edges) {
    if (e.routingMode === 'manual') continue;
    const key = corridorKey(e);
    const list = groups.get(key);
    if (list) list.push(e.id);
    else groups.set(key, [e.id]);
  }
  const out = new Map<string, number>();
  for (const ids of groups.values()) {
    if (ids.length <= 1) {
      if (ids[0]) out.set(ids[0], 0);
      continue;
    }
    ids.forEach((id, i) => out.set(id, duplicateOffsetPx(i, ids.length)));
  }
  return out;
}

/**
 * Screen-space path for an edge — the single source of truth shared by
 * {@link import('./edges.js').drawEdge} and edge hit-testing so edges stay
 * clickable exactly where they are drawn. Hit testing uses polylines only.
 *
 * lw-chg-032 P8.6: when the edge carries in-memory routed geometry from the
 * profile-selected EdgeRouter (attached by the view resolver), that world
 * polyline is transformed to screen and returned; `offsetPx` is ignored
 * because the router already spread the ports. Edges without routed geometry
 * (hand-built specs, self-loops, dangling ends) keep the legacy computation.
 */
export function computeEdgePath(
  edge: EdgePathInput,
  sourceNode: RenderNode,
  targetNode: RenderNode,
  viewport: Viewport,
  offsetPx = 0,
): EdgePath | null {
  const routed = edge.routed;
  if (routed && routed.points.length >= 2) {
    return routedScreenPath(routed.points, viewport);
  }
  if (edge.routingMode === 'manual' && edge.waypoints && edge.waypoints.length > 0) {
    return computeWaypointPath(edge, sourceNode, targetNode, viewport);
  }
  if (edge.routing === 'straight') {
    return computeStraightPath(edge, sourceNode, targetNode, viewport, offsetPx);
  }
  return computeOrthogonalPath(edge, sourceNode, targetNode, viewport, offsetPx);
}

/** Screen polyline for router-attached world points; label anchor at the longest segment midpoint. */
function routedScreenPath(
  worldPoints: readonly { x: number; y: number }[],
  viewport: Viewport,
): EdgePath | null {
  const points = worldPoints.map((p) => worldToScreen(viewport, p.x, p.y));
  const first = points[0]!;
  // Degenerate polyline (every point coincides): nothing drawable, like the legacy null paths.
  if (points.every((p) => Math.abs(p.x - first.x) < 1e-6 && Math.abs(p.y - first.y) < 1e-6)) {
    return null;
  }
  let bestA = points[0]!;
  let bestB = points[1]!;
  let bestLen = -1;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) {
      bestLen = len;
      bestA = a;
      bestB = b;
    }
  }
  return {
    kind: 'polyline',
    points,
    labelX: (bestA.x + bestB.x) / 2,
    labelY: (bestA.y + bestB.y) / 2,
  };
}

/**
 * World attach point of one edge end: the explicit handle when it names a
 * known handle of the node, else the fallback (facing) side centre. Exported
 * for the router wiring (edge-routing.ts), which must resolve sides and
 * manual attach points exactly like the legacy path computation.
 */
export function attachWorld(
  node: RenderNode,
  handleId: string | undefined,
  fallback: HandleSide,
): { x: number; y: number; side: HandleSide } {
  const id = handleId && handleSideOf(node, handleId) ? handleId : fallback;
  const side = handleSideOf(node, id) ?? fallback;
  return { ...handleWorldPoint(node, id), side };
}

function sideShift(side: HandleSide, offsetWorld: number): { dx: number; dy: number } {
  if (side === 'n' || side === 's') return { dx: offsetWorld, dy: 0 };
  return { dx: 0, dy: offsetWorld };
}

/**
 * Straight style: one segment between the two ports (explicit handles or the
 * facing sides), no waypoints, label at the midpoint, arrowhead along the segment.
 */
function computeStraightPath(
  edge: EdgePathInput,
  sourceNode: RenderNode,
  targetNode: RenderNode,
  viewport: Viewport,
  offsetPx: number,
): EdgePath | null {
  const facing = facingHandleIds(sourceNode, targetNode);
  const src = attachWorld(sourceNode, edge.sourceHandle, facing.sourceHandle);
  const tgt = attachWorld(targetNode, edge.targetHandle, facing.targetHandle);
  const sShift = sideShift(src.side, offsetPx);
  const tShift = sideShift(tgt.side, offsetPx);
  const s = worldToScreen(viewport, src.x + sShift.dx, src.y + sShift.dy);
  const t = worldToScreen(viewport, tgt.x + tShift.dx, tgt.y + tShift.dy);
  if (Math.hypot(t.x - s.x, t.y - s.y) < 1e-6) return null;
  return {
    kind: 'polyline',
    points: [s, t],
    labelX: (s.x + t.x) / 2,
    labelY: (s.y + t.y) / 2,
  };
}

/**
 * World-space Manhattan vertices including attach points (for seeding manual routes).
 */
export function orthogonalWorldPoints(
  sourceNode: RenderNode,
  targetNode: RenderNode,
  sourceHandle?: string,
  targetHandle?: string,
  offsetWorld = 0,
): { x: number; y: number }[] | null {
  const facing = facingHandleIds(sourceNode, targetNode);
  const src = attachWorld(sourceNode, sourceHandle, facing.sourceHandle);
  const tgt = attachWorld(targetNode, targetHandle, facing.targetHandle);
  const ss = sideShift(src.side, offsetWorld);
  const ts = sideShift(tgt.side, offsetWorld);
  const sx = src.x + ss.dx;
  const sy = src.y + ss.dy;
  const tx = tgt.x + ts.dx;
  const ty = tgt.y + ts.dy;
  const dx = tx - sx;
  const dy = ty - sy;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return null;

  const points: { x: number; y: number }[] = [];
  if (Math.abs(dx) >= Math.abs(dy)) {
    const midX = (sx + tx) / 2;
    points.push({ x: sx, y: sy });
    if (Math.abs(dy) > 1e-6) {
      points.push({ x: midX, y: sy });
      points.push({ x: midX, y: ty });
    }
    points.push({ x: tx, y: ty });
  } else {
    const midY = (sy + ty) / 2;
    points.push({ x: sx, y: sy });
    if (Math.abs(dx) > 1e-6) {
      points.push({ x: sx, y: midY });
      points.push({ x: tx, y: midY });
    }
    points.push({ x: tx, y: ty });
  }
  return points;
}

function computeOrthogonalPath(
  edge: EdgePathInput,
  sourceNode: RenderNode,
  targetNode: RenderNode,
  viewport: Viewport,
  offsetPx: number,
): EdgePath | null {
  if (edge.sourceHandle || edge.targetHandle || offsetPx !== 0) {
    const world = orthogonalWorldPoints(
      sourceNode,
      targetNode,
      edge.sourceHandle,
      edge.targetHandle,
      offsetPx,
    );
    if (!world || world.length < 2) return null;
    const points = world.map((p) => worldToScreen(viewport, p.x, p.y));
    const segIdx = points.length >= 4 ? 1 : 0;
    const a = points[segIdx]!;
    const b = points[segIdx + 1]!;
    return {
      kind: 'polyline',
      points,
      labelX: (a.x + b.x) / 2,
      labelY: (a.y + b.y) / 2,
    };
  }

  const s = viewport.scale;
  const sw = (sourceNode.width ?? NODE_WIDTH) * s;
  const sh = (sourceNode.height ?? NODE_HEIGHT) * s;
  const tw = (targetNode.width ?? NODE_WIDTH) * s;
  const th = (targetNode.height ?? NODE_HEIGHT) * s;
  const sTopLeft = worldToScreen(viewport, sourceNode.x, sourceNode.y);
  const tTopLeft = worldToScreen(viewport, targetNode.x, targetNode.y);
  const scx = sTopLeft.x + sw / 2;
  const scy = sTopLeft.y + sh / 2;
  const tcx = tTopLeft.x + tw / 2;
  const tcy = tTopLeft.y + th / 2;

  const dx = tcx - scx;
  const dy = tcy - scy;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return null;

  const points: { x: number; y: number }[] = [];
  if (Math.abs(dx) >= Math.abs(dy)) {
    const sx = dx >= 0 ? sTopLeft.x + sw : sTopLeft.x;
    const tx = dx >= 0 ? tTopLeft.x : tTopLeft.x + tw;
    const midX = (sx + tx) / 2;
    points.push({ x: sx, y: scy });
    if (Math.abs(dy) > 1e-6) {
      points.push({ x: midX, y: scy });
      points.push({ x: midX, y: tcy });
    }
    points.push({ x: tx, y: tcy });
  } else {
    const sy = dy >= 0 ? sTopLeft.y + sh : sTopLeft.y;
    const ty = dy >= 0 ? tTopLeft.y : tTopLeft.y + th;
    const midY = (sy + ty) / 2;
    points.push({ x: scx, y: sy });
    if (Math.abs(dx) > 1e-6) {
      points.push({ x: scx, y: midY });
      points.push({ x: tcx, y: midY });
    }
    points.push({ x: tcx, y: ty });
  }

  const segIdx = points.length >= 4 ? 1 : 0;
  const a = points[segIdx]!;
  const b = points[segIdx + 1]!;
  return {
    kind: 'polyline',
    points,
    labelX: (a.x + b.x) / 2,
    labelY: (a.y + b.y) / 2,
  };
}

function computeWaypointPath(
  edge: EdgePathInput,
  sourceNode: RenderNode,
  targetNode: RenderNode,
  viewport: Viewport,
): EdgePath | null {
  const facing = facingHandleIds(sourceNode, targetNode);
  const src = attachWorld(sourceNode, edge.sourceHandle, facing.sourceHandle);
  const tgt = attachWorld(targetNode, edge.targetHandle, facing.targetHandle);
  const world = [{ x: src.x, y: src.y }, ...(edge.waypoints ?? []), { x: tgt.x, y: tgt.y }];
  const points = world.map((p) => worldToScreen(viewport, p.x, p.y));
  if (points.length < 2) return null;
  const segIdx = Math.max(0, Math.floor((points.length - 2) / 2));
  const a = points[segIdx]!;
  const b = points[segIdx + 1]!;
  return {
    kind: 'polyline',
    points,
    labelX: (a.x + b.x) / 2,
    labelY: (a.y + b.y) / 2,
  };
}

/** Direction (radians) of the final approach into the target, for arrowheads. */
export function edgePathEndAngle(path: EdgePath): number {
  const n = path.points.length;
  const a = path.points[n - 2]!;
  const b = path.points[n - 1]!;
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** Terminal point of the path (arrow tip). */
export function edgePathEnd(path: EdgePath): { x: number; y: number } {
  return path.points[path.points.length - 1]!;
}

function pointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-9) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * abx + (py - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

/** Closest point on a segment, plus distance and t in [0,1]. */
export function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; t: number; dist: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-9) {
    return { x: ax, y: ay, t: 0, dist: Math.hypot(px - ax, py - ay) };
  }
  let t = ((px - ax) * abx + (py - ay) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * abx;
  const y = ay + t * aby;
  return { x, y, t, dist: Math.hypot(px - x, py - y) };
}

/** Minimum distance (screen px) from a point to the edge path (polylines only). */
export function edgePathDistance(path: EdgePath, px: number, py: number): number {
  let min = Infinity;
  for (let i = 0; i < path.points.length - 1; i++) {
    const a = path.points[i]!;
    const b = path.points[i + 1]!;
    min = Math.min(min, pointToSegment(px, py, a.x, a.y, b.x, b.y));
  }
  return min;
}
