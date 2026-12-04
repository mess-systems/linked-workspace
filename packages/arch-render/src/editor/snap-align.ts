// SPDX-License-Identifier: AGPL-3.0-only
import type { RenderNode } from '@linked-workspace/arch-core';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import type { ResizeCorner } from './selection-chrome.js';

export const SNAP_GRID = 24;
export const SNAP_THRESHOLD_SCREEN_PX = 6;
export const SNAP_MIN_W = 96;
export const SNAP_MIN_H = 48;

export type AlignmentGuides = { v: number[]; h: number[] };

export type SnapAlignNode = Pick<RenderNode, 'id' | 'x' | 'y'> & {
  width?: number;
  height?: number;
};

function nodeW(n: SnapAlignNode): number {
  return n.width ?? NODE_WIDTH;
}

function nodeH(n: SnapAlignNode): number {
  return n.height ?? NODE_HEIGHT;
}

function worldThreshold(viewportScale: number): number {
  return SNAP_THRESHOLD_SCREEN_PX / Math.max(viewportScale, 0.001);
}

function roundToGrid(v: number, grid: number): number {
  return Math.round(v / grid) * grid;
}

/** Left / center / right (or top / center / bottom) lines for a node. */
export function nodeAlignmentLines(n: SnapAlignNode): { x: number[]; y: number[] } {
  const w = nodeW(n);
  const h = nodeH(n);
  return {
    x: [n.x, n.x + w / 2, n.x + w],
    y: [n.y, n.y + h / 2, n.y + h],
  };
}

export function collectAlignmentTargets(
  nodes: readonly SnapAlignNode[],
  excludeIds: ReadonlySet<string>,
): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  for (const other of nodes) {
    if (excludeIds.has(other.id)) continue;
    const lines = nodeAlignmentLines(other);
    x.push(...lines.x);
    y.push(...lines.y);
  }
  return { x, y };
}

type BestSnap = { delta: number; guide: number };

function findBestSnap(candidates: readonly number[], targets: readonly number[], threshold: number): BestSnap | null {
  let best: BestSnap | null = null;
  for (const t of targets) {
    for (const c of candidates) {
      const d = t - c;
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best.delta))) {
        best = { delta: d, guide: t };
      }
    }
  }
  return best;
}

/**
 * Snap a proposed drag position: edges/centers align to other nodes (within
 * ~6 screen px), otherwise fall back to the dot grid. Guides only for node snaps.
 */
export function snapNodePosition(
  px: number,
  py: number,
  dragNode: SnapAlignNode,
  others: readonly SnapAlignNode[],
  excludeIds: ReadonlySet<string>,
  viewportScale: number,
  grid: number = SNAP_GRID,
): { x: number; y: number; guides: AlignmentGuides | null } {
  const nw = nodeW(dragNode);
  const nh = nodeH(dragNode);
  const threshold = worldThreshold(viewportScale);
  const targets = collectAlignmentTargets(others, excludeIds);
  const candX = [px, px + nw / 2, px + nw];
  const candY = [py, py + nh / 2, py + nh];
  const bestX = findBestSnap(candX, targets.x, threshold);
  const bestY = findBestSnap(candY, targets.y, threshold);
  const x = bestX ? px + bestX.delta : roundToGrid(px, grid);
  const y = bestY ? py + bestY.delta : roundToGrid(py, grid);
  const v = bestX ? [bestX.guide] : [];
  const h = bestY ? [bestY.guide] : [];
  return { x, y, guides: v.length || h.length ? { v, h } : null };
}

type AxisProposal = { absDelta: number; guide: number; apply: () => { x: number; y: number; w: number; h: number } };

function pickBestProposal(proposals: AxisProposal[]): AxisProposal | null {
  let best: AxisProposal | null = null;
  for (const p of proposals) {
    if (best === null || p.absDelta < best.absDelta) best = p;
  }
  return best;
}

/**
 * Snap a proposed resize rect so moving edges/centers align to other nodes.
 * The opposite corner stays anchored for the given resize handle.
 */
export function snapNodeResize(
  rect: { x: number; y: number; width: number; height: number },
  corner: ResizeCorner,
  others: readonly SnapAlignNode[],
  excludeIds: ReadonlySet<string>,
  viewportScale: number,
  opts?: { minW?: number; minH?: number; grid?: number },
): { x: number; y: number; width: number; height: number; guides: AlignmentGuides | null } {
  const minW = opts?.minW ?? SNAP_MIN_W;
  const minH = opts?.minH ?? SNAP_MIN_H;
  const grid = opts?.grid ?? SNAP_GRID;
  const threshold = worldThreshold(viewportScale);
  const targets = collectAlignmentTargets(others, excludeIds);

  let { x, y, width: w, height: h } = rect;
  const right0 = x + w;
  const bottom0 = y + h;
  const moveLeft = corner === 'nw' || corner === 'sw';
  const moveTop = corner === 'nw' || corner === 'ne';
  const moveRight = corner === 'ne' || corner === 'se';
  const moveBottom = corner === 'sw' || corner === 'se';

  const xProposals: AxisProposal[] = [];
  const yProposals: AxisProposal[] = [];

  for (const ox of targets.x) {
    if (moveRight) {
      const dRight = ox - (x + w);
      if (Math.abs(dRight) <= threshold) {
        const nw = w + dRight;
        if (nw >= minW) {
          xProposals.push({
            absDelta: Math.abs(dRight),
            guide: ox,
            apply: () => ({ x, y, w: nw, h }),
          });
        }
      }
      const dCx = ox - (x + w / 2);
      if (Math.abs(dCx) <= threshold) {
        const nw = 2 * (ox - x);
        if (nw >= minW) {
          xProposals.push({
            absDelta: Math.abs(dCx),
            guide: ox,
            apply: () => ({ x, y, w: nw, h }),
          });
        }
      }
    }
    if (moveLeft) {
      const dLeft = ox - x;
      if (Math.abs(dLeft) <= threshold) {
        const nw = right0 - ox;
        if (nw >= minW) {
          xProposals.push({
            absDelta: Math.abs(dLeft),
            guide: ox,
            apply: () => ({ x: ox, y, w: nw, h }),
          });
        }
      }
      const dCx = ox - (x + w / 2);
      if (Math.abs(dCx) <= threshold) {
        const nw = 2 * (right0 - ox);
        if (nw >= minW) {
          xProposals.push({
            absDelta: Math.abs(dCx),
            guide: ox,
            apply: () => ({ x: right0 - nw, y, w: nw, h }),
          });
        }
      }
    }
  }

  for (const oy of targets.y) {
    if (moveBottom) {
      const dBottom = oy - (y + h);
      if (Math.abs(dBottom) <= threshold) {
        const nh = h + dBottom;
        if (nh >= minH) {
          yProposals.push({
            absDelta: Math.abs(dBottom),
            guide: oy,
            apply: () => ({ x, y, w, h: nh }),
          });
        }
      }
      const dCy = oy - (y + h / 2);
      if (Math.abs(dCy) <= threshold) {
        const nh = 2 * (oy - y);
        if (nh >= minH) {
          yProposals.push({
            absDelta: Math.abs(dCy),
            guide: oy,
            apply: () => ({ x, y, w, h: nh }),
          });
        }
      }
    }
    if (moveTop) {
      const dTop = oy - y;
      if (Math.abs(dTop) <= threshold) {
        const nh = bottom0 - oy;
        if (nh >= minH) {
          yProposals.push({
            absDelta: Math.abs(dTop),
            guide: oy,
            apply: () => ({ x, y: oy, w, h: nh }),
          });
        }
      }
      const dCy = oy - (y + h / 2);
      if (Math.abs(dCy) <= threshold) {
        const nh = 2 * (bottom0 - oy);
        if (nh >= minH) {
          yProposals.push({
            absDelta: Math.abs(dCy),
            guide: oy,
            apply: () => ({ x, y: bottom0 - nh, w, h: nh }),
          });
        }
      }
    }
  }

  const bestX = pickBestProposal(xProposals);
  const bestY = pickBestProposal(yProposals);

  if (bestX) {
    const next = bestX.apply();
    x = next.x;
    w = next.w;
  } else {
    // Silent grid snap on the moving edge.
    if (moveRight) {
      const snappedRight = roundToGrid(x + w, grid);
      w = Math.max(minW, snappedRight - x);
    } else if (moveLeft) {
      const snappedLeft = roundToGrid(x, grid);
      w = Math.max(minW, right0 - snappedLeft);
      x = right0 - w;
    }
  }

  if (bestY) {
    // Recompute proposals against the (possibly updated) x/w so apply closures
    // that close over outer x/y/w/h stay consistent for Y-only fields.
    // bestY.apply already captured the pre-X values for w/h on y-axis; re-apply
    // using current x/w and the guide math from the winning proposal type.
    const next = bestY.apply();
    y = next.y;
    h = next.h;
  } else {
    if (moveBottom) {
      const snappedBottom = roundToGrid(y + h, grid);
      h = Math.max(minH, snappedBottom - y);
    } else if (moveTop) {
      const snappedTop = roundToGrid(y, grid);
      h = Math.max(minH, bottom0 - snappedTop);
      y = bottom0 - h;
    }
  }

  const v = bestX ? [bestX.guide] : [];
  const hGuides = bestY ? [bestY.guide] : [];
  return {
    x,
    y,
    width: w,
    height: h,
    guides: v.length || hGuides.length ? { v, h: hGuides } : null,
  };
}

/**
 * Snap a waypoint to nearby node edges/centers, other waypoints, then the grid.
 */
export function snapWaypoint(
  x: number,
  y: number,
  nodes: readonly SnapAlignNode[],
  otherWaypoints: readonly { x: number; y: number }[],
  viewportScale: number,
  grid: number = SNAP_GRID,
): { x: number; y: number; guides: AlignmentGuides | null } {
  const threshold = worldThreshold(viewportScale);
  const targets = collectAlignmentTargets(nodes, new Set());
  for (const wp of otherWaypoints) {
    targets.x.push(wp.x);
    targets.y.push(wp.y);
  }
  const bestX = findBestSnap([x], targets.x, threshold);
  const bestY = findBestSnap([y], targets.y, threshold);
  const nx = bestX ? x + bestX.delta : roundToGrid(x, grid);
  const ny = bestY ? y + bestY.delta : roundToGrid(y, grid);
  const v = bestX ? [bestX.guide] : [];
  const h = bestY ? [bestY.guide] : [];
  return { x: nx, y: ny, guides: v.length || h.length ? { v, h } : null };
}
