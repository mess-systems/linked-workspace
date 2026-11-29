// SPDX-License-Identifier: AGPL-3.0-only
import type { DiagramEdge, DiagramNode, DiagramSpec } from '../schema/diagram-spec.js';
import { computeEdgePath, duplicateOffsetMap, edgePathDistance } from './edge-geometry.js';
import { hitTestResizeCornerAtWorld, nodeWorldRect } from './selection-chrome.js';
import type { Viewport } from './viewport.js';
import { worldToScreen } from './viewport.js';

function pointInNodeWorld(node: DiagramNode, worldX: number, worldY: number): boolean {
  const { x, y, w, h } = nodeWorldRect(node);
  return worldX >= x && worldX <= x + w && worldY >= y && worldY <= y + h;
}

/** SE-corner resize grip (legacy). Prefer {@link hitTestResizeCornerAtWorld}. */
export function hitTestResizeHandleAtWorld(
  node: DiagramNode,
  worldX: number,
  worldY: number,
  viewportScale: number,
): boolean {
  return hitTestResizeCornerAtWorld(node, worldX, worldY, viewportScale) === 'se';
}

/**
 * Top-most hit at a point, but **prefer non-`GROUPING` nodes** when the point lies on both a
 * member and its frame underlay (so members stay selectable; empty frame padding still picks the frame).
 * Among overlapping `GROUPING` frames, prefer the smallest (innermost) frame.
 */
export function hitTestNodeAtWorld(spec: DiagramSpec, worldX: number, worldY: number): DiagramNode | null {
  const hits: DiagramNode[] = [];
  for (let i = spec.nodes.length - 1; i >= 0; i--) {
    const node = spec.nodes[i]!;
    if (pointInNodeWorld(node, worldX, worldY)) hits.push(node);
  }
  if (hits.length === 0) return null;
  const nonGroup = hits.find((n) => n.type !== 'GROUPING');
  if (nonGroup) return nonGroup;
  const groups = hits.filter((n) => n.type === 'GROUPING');
  if (groups.length > 0) {
    return groups.reduce((best, n) => {
      const bw = (best.width ?? 180) * (best.height ?? 80);
      const nw = (n.width ?? 180) * (n.height ?? 80);
      return nw < bw ? n : best;
    });
  }
  return hits[0] ?? null;
}

export function hitTestEdgeAtWorld(
  spec: DiagramSpec,
  viewport: Viewport,
  worldX: number,
  worldY: number,
  thresholdPx = 8,
): DiagramEdge | null {
  const screenPt = worldToScreen(viewport, worldX, worldY);
  const nodeById = new Map(spec.nodes.map((n) => [n.id, n]));
  const offsets = duplicateOffsetMap(spec.edges);

  for (const edge of spec.edges) {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    if (!sourceNode || !targetNode) continue;

    const path = computeEdgePath(edge, sourceNode, targetNode, viewport, offsets.get(edge.id) ?? 0);
    if (!path) continue;
    if (edgePathDistance(path, screenPt.x, screenPt.y) < thresholdPx) return edge;
  }
  return null;
}
