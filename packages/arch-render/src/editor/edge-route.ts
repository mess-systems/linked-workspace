// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramEdge, DiagramNode } from '../schema/diagram-spec.js';
import type { EdgeWaypoint } from '../schema/arch-types.js';
import {
  closestPointOnSegment,
  orthogonalWorldPoints,
} from './edge-geometry.js';
import { facingHandleIds, handleWorldPoint } from './handles.js';

export const ROUTE_STALE_THRESHOLD = 96;

export type WorldPoint = { x: number; y: number };

function attachPoints(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  sourceHandle?: string,
  targetHandle?: string,
): { src: WorldPoint; tgt: WorldPoint } {
  const facing = facingHandleIds(sourceNode, targetNode);
  const srcId = sourceHandle ?? facing.sourceHandle;
  const tgtId = targetHandle ?? facing.targetHandle;
  return {
    src: handleWorldPoint(sourceNode, srcId),
    tgt: handleWorldPoint(targetNode, tgtId),
  };
}

export function currentRouteAnchors(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  sourceHandle?: string,
  targetHandle?: string,
): { sx: number; sy: number; tx: number; ty: number } {
  const { src, tgt } = attachPoints(sourceNode, targetNode, sourceHandle, targetHandle);
  return { sx: src.x, sy: src.y, tx: tgt.x, ty: tgt.y };
}

export function isRouteStale(
  anchors: DiagramEdge['routeAnchors'],
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  sourceHandle?: string,
  targetHandle?: string,
  threshold = ROUTE_STALE_THRESHOLD,
): boolean {
  if (!anchors) return false;
  const now = currentRouteAnchors(sourceNode, targetNode, sourceHandle, targetHandle);
  const ds = Math.hypot(now.sx - anchors.sx, now.sy - anchors.sy);
  const dt = Math.hypot(now.tx - anchors.tx, now.ty - anchors.ty);
  return ds > threshold || dt > threshold;
}

/** Interior waypoints from the current auto orthogonal path. */
export function seedWaypointsFromOrthogonal(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  sourceHandle?: string,
  targetHandle?: string,
): EdgeWaypoint[] {
  const pts = orthogonalWorldPoints(sourceNode, targetNode, sourceHandle, targetHandle, 0);
  if (!pts || pts.length <= 2) return [];
  return pts.slice(1, -1).map((p) => ({ x: p.x, y: p.y }));
}

/**
 * One interior point on the straight handle-to-handle line so manual edit
 * starts as a free diagonal (or straight) polyline, not forced elbows.
 */
export function seedWaypointsFromStraight(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  sourceHandle?: string,
  targetHandle?: string,
): EdgeWaypoint[] {
  const { src, tgt } = attachPoints(sourceNode, targetNode, sourceHandle, targetHandle);
  return [{ x: (src.x + tgt.x) / 2, y: (src.y + tgt.y) / 2 }];
}

function collapseColinear(points: WorldPoint[]): WorldPoint[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));
  const out: WorldPoint[] = [{ ...points[0]! }];
  for (let i = 1; i < points.length; i++) {
    const cur = points[i]!;
    const prev = out[out.length - 1]!;
    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) < 1e-6) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2]!;
      const b = prev;
      const sameH = Math.abs(a.y - b.y) < 1e-6 && Math.abs(b.y - cur.y) < 1e-6;
      const sameV = Math.abs(a.x - b.x) < 1e-6 && Math.abs(b.x - cur.x) < 1e-6;
      if (sameH || sameV) {
        out[out.length - 1] = { ...cur };
        continue;
      }
    }
    out.push({ ...cur });
  }
  return out;
}

/** Insert L-bends so every segment is horizontal or vertical. */
export function orthogonalizePoints(points: WorldPoint[]): WorldPoint[] {
  if (points.length < 2) return points.map((p) => ({ ...p }));
  const raw: WorldPoint[] = [{ ...points[0]! }];
  for (let i = 1; i < points.length; i++) {
    const prev = raw[raw.length - 1]!;
    const cur = points[i]!;
    if (Math.abs(prev.x - cur.x) < 1e-6 || Math.abs(prev.y - cur.y) < 1e-6) {
      raw.push({ ...cur });
    } else {
      raw.push({ x: cur.x, y: prev.y });
      raw.push({ ...cur });
    }
  }
  return collapseColinear(raw);
}

export function fullRoutePoints(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  waypoints: readonly EdgeWaypoint[],
  sourceHandle?: string,
  targetHandle?: string,
): WorldPoint[] {
  const { src, tgt } = attachPoints(sourceNode, targetNode, sourceHandle, targetHandle);
  return [{ x: src.x, y: src.y }, ...waypoints.map((p) => ({ x: p.x, y: p.y })), { x: tgt.x, y: tgt.y }];
}

/** Re-elbow a manual route so every segment is horizontal or vertical. */
export function orthogonalizedInteriorWaypoints(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  waypoints: readonly EdgeWaypoint[],
  sourceHandle?: string,
  targetHandle?: string,
): EdgeWaypoint[] {
  const pts = fullRoutePoints(sourceNode, targetNode, waypoints, sourceHandle, targetHandle);
  return orthogonalizePoints(pts)
    .slice(1, -1)
    .map((p) => ({ x: p.x, y: p.y }));
}

export function segmentMidpoints(points: readonly WorldPoint[]): WorldPoint[] {
  const mids: WorldPoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    mids.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  return mids;
}

export function hitTestWaypointIndex(
  waypoints: readonly EdgeWaypoint[],
  worldX: number,
  worldY: number,
  viewportScale: number,
): number | null {
  const r = Math.min(Math.max(10 / Math.max(viewportScale, 0.001), 6), 16);
  const r2 = r * r;
  let best: number | null = null;
  let bestD = r2;
  for (let i = 0; i < waypoints.length; i++) {
    const p = waypoints[i]!;
    const d = (worldX - p.x) ** 2 + (worldY - p.y) ** 2;
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Index of the segment whose midpoint handle was hit (0 = first segment). */
export function hitTestSegmentMidIndex(
  points: readonly WorldPoint[],
  worldX: number,
  worldY: number,
  viewportScale: number,
): number | null {
  const r = Math.min(Math.max(9 / Math.max(viewportScale, 0.001), 6), 16);
  const r2 = r * r;
  let best: number | null = null;
  let bestD = r2;
  const mids = segmentMidpoints(points);
  for (let i = 0; i < mids.length; i++) {
    const p = mids[i]!;
    const d = (worldX - p.x) ** 2 + (worldY - p.y) ** 2;
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function insertWaypointOnRoute(
  sourceNode: DiagramNode,
  targetNode: DiagramNode,
  waypoints: readonly EdgeWaypoint[],
  worldX: number,
  worldY: number,
  sourceHandle?: string,
  targetHandle?: string,
): { waypoints: EdgeWaypoint[]; index: number } {
  const pts = fullRoutePoints(sourceNode, targetNode, waypoints, sourceHandle, targetHandle);
  let bestSeg = 0;
  let best = closestPointOnSegment(worldX, worldY, pts[0]!.x, pts[0]!.y, pts[1]!.x, pts[1]!.y);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const c = closestPointOnSegment(worldX, worldY, a.x, a.y, b.x, b.y);
    if (c.dist < best.dist) {
      best = c;
      bestSeg = i;
    }
  }
  const next = waypoints.map((p) => ({ x: p.x, y: p.y }));
  next.splice(bestSeg, 0, { x: worldX, y: worldY });
  return { waypoints: next, index: bestSeg };
}

export function insertWaypointAtSegment(
  waypoints: readonly EdgeWaypoint[],
  segmentIndex: number,
  point: WorldPoint,
): { waypoints: EdgeWaypoint[]; index: number } {
  const next = waypoints.map((p) => ({ x: p.x, y: p.y }));
  next.splice(segmentIndex, 0, { x: point.x, y: point.y });
  return { waypoints: next, index: segmentIndex };
}

export function replaceWaypoint(
  waypoints: readonly EdgeWaypoint[],
  index: number,
  point: WorldPoint,
): EdgeWaypoint[] {
  return waypoints.map((p, i) => (i === index ? { x: point.x, y: point.y } : { x: p.x, y: p.y }));
}

export function removeWaypoint(waypoints: readonly EdgeWaypoint[], index: number): EdgeWaypoint[] {
  return waypoints.filter((_, i) => i !== index).map((p) => ({ x: p.x, y: p.y }));
}
