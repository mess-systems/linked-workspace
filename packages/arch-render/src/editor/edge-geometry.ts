// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramEdge, DiagramNode } from '../schema/diagram-spec.js';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import {
  facingHandleIds,
  handleSideOf,
  handleWorldPoint,
  type HandleSide,
} from './handles.js';
import type { Viewport } from './viewport.js';
import { getNodeCenter, worldToScreen } from './viewport.js';

export type EdgePath =
  | {
      kind: 'quadratic';
      sx: number;
      sy: number;
      cx: number;
      cy: number;
      tx: number;
      ty: number;
      /** Label anchor (screen px). */
      labelX: number;
      labelY: number;
    }
  | {
      kind: 'polyline';
      points: { x: number; y: number }[];
      labelX: number;
      labelY: number;
    };

export type EdgePathInput = Pick<
  DiagramEdge,
  'routing' | 'sourceHandle' | 'targetHandle' | 'routingMode' | 'waypoints'
>;

const DUPLICATE_STEP_PX = 8;

export function duplicateOffsetPx(index: number, count: number): number {
  if (count <= 1 || index < 0) return 0;
  const sign = index % 2 === 0 ? -1 : 1;
  const mag = Math.ceil((index + 1) / 2) * DUPLICATE_STEP_PX;
  return sign * mag;
}

function corridorKey(
  e: Pick<DiagramEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle' | 'routingMode'>,
): string {
  return `${e.source}\0${e.target}\0${e.sourceHandle ?? ''}\0${e.targetHandle ?? ''}`;
}

/** World-px perpendicular/side offset for a duplicate auto-route edge (0 if unique). */
export function duplicateOffsetMap(
  edges: readonly Pick<
    DiagramEdge,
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
 * {@link import('./edges.js').drawEdge} and edge hit-testing so orthogonal
 * and curved edges stay clickable exactly where they are drawn.
 */
export function computeEdgePath(
  edge: EdgePathInput,
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  viewport: Viewport,
  offsetPx = 0,
): EdgePath | null {
  if (edge.routingMode === 'manual' && edge.waypoints && edge.waypoints.length > 0) {
    return computeWaypointPath(edge, sourceNode, targetNode, viewport);
  }
  if (edge.routing === 'orthogonal') {
    return computeOrthogonalPath(edge, sourceNode, targetNode, viewport, offsetPx);
  }
  return computeQuadraticPath(edge, sourceNode, targetNode, viewport, offsetPx);
}

function attachWorld(
  node: DiagramNode,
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

function computeQuadraticPath(
  edge: EdgePathInput,
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  viewport: Viewport,
  offsetPx: number,
): EdgePath | null {
  const facing = facingHandleIds(sourceNode, targetNode);
  const useHandles = Boolean(edge.sourceHandle || edge.targetHandle);

  const sourceW = getNodeCenter(sourceNode);
  const targetW = getNodeCenter(targetNode);
  const source = worldToScreen(viewport, sourceW.x, sourceW.y);
  const target = worldToScreen(viewport, targetW.x, targetW.y);

  const dx0 = target.x - source.x;
  const dy0 = target.y - source.y;
  const dist0 = Math.sqrt(dx0 * dx0 + dy0 * dy0);
  if (dist0 < 1e-6) return null;
  const nx0 = dx0 / dist0;
  const ny0 = dy0 / dist0;

  let sx: number;
  let sy: number;
  let tx: number;
  let ty: number;

  if (useHandles) {
    const src = attachWorld(sourceNode, edge.sourceHandle, facing.sourceHandle);
    const tgt = attachWorld(targetNode, edge.targetHandle, facing.targetHandle);
    const sShift = sideShift(src.side, offsetPx);
    const tShift = sideShift(tgt.side, offsetPx);
    const s = worldToScreen(viewport, src.x + sShift.dx, src.y + sShift.dy);
    const t = worldToScreen(viewport, tgt.x + tShift.dx, tgt.y + tShift.dy);
    sx = s.x;
    sy = s.y;
    tx = t.x;
    ty = t.y;
  } else {
    const sw = sourceNode.width ?? NODE_WIDTH;
    const sh = sourceNode.height ?? NODE_HEIGHT;
    const tw = targetNode.width ?? NODE_WIDTH;
    const th = targetNode.height ?? NODE_HEIGHT;
    sx = source.x + nx0 * ((sw / 2) * viewport.scale);
    sy = source.y + ny0 * ((sh / 2) * viewport.scale);
    tx = target.x - nx0 * ((tw / 2) * viewport.scale);
    ty = target.y - ny0 * ((th / 2) * viewport.scale);
    if (offsetPx !== 0) {
      sx += -ny0 * offsetPx * viewport.scale;
      sy += nx0 * offsetPx * viewport.scale;
      tx += -ny0 * offsetPx * viewport.scale;
      ty += nx0 * offsetPx * viewport.scale;
    }
  }

  const midX = (sx + tx) / 2;
  const midY = (sy + ty) / 2;
  const bend = (40 + (useHandles ? offsetPx : 0)) * viewport.scale;
  const nx = useHandles ? (tx - sx) / Math.max(Math.hypot(tx - sx, ty - sy), 1e-6) : nx0;
  const ny = useHandles ? (ty - sy) / Math.max(Math.hypot(tx - sx, ty - sy), 1e-6) : ny0;
  const cx = midX + -ny * bend;
  const cy = midY + nx * bend;

  return { kind: 'quadratic', sx, sy, cx, cy, tx, ty, labelX: midX, labelY: midY };
}

/**
 * World-space Manhattan vertices including attach points (for seeding manual routes).
 */
export function orthogonalWorldPoints(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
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
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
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
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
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
  if (path.kind === 'quadratic') {
    return Math.atan2(path.ty - path.cy, path.tx - path.cx);
  }
  const n = path.points.length;
  const a = path.points[n - 2]!;
  const b = path.points[n - 1]!;
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** Terminal point of the path (arrow tip). */
export function edgePathEnd(path: EdgePath): { x: number; y: number } {
  if (path.kind === 'quadratic') return { x: path.tx, y: path.ty };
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

/** Minimum distance (screen px) from a point to the edge path. */
export function edgePathDistance(path: EdgePath, px: number, py: number): number {
  if (path.kind === 'polyline') {
    let min = Infinity;
    for (let i = 0; i < path.points.length - 1; i++) {
      const a = path.points[i]!;
      const b = path.points[i + 1]!;
      min = Math.min(min, pointToSegment(px, py, a.x, a.y, b.x, b.y));
    }
    return min;
  }
  let minDist = Infinity;
  for (let t = 0; t <= 1; t += 0.05) {
    const x = (1 - t) * (1 - t) * path.sx + 2 * (1 - t) * t * path.cx + t * t * path.tx;
    const y = (1 - t) * (1 - t) * path.sy + 2 * (1 - t) * t * path.cy + t * t * path.ty;
    minDist = Math.min(minDist, Math.hypot(px - x, py - y));
  }
  return minDist;
}
