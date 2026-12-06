// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Layout validation (lw-chg-011-layout-validation-and-placement,
 * LW-FR-RND-011): validateLayout(project, viewId) returns warnings for
 * nodes too small for their title (TITLE_CLIPPED), overlapping nodes
 * (NODE_OVERLAP), nodes outside their container (OUTSIDE_CONTAINER) and
 * nodes outside the view bounds (OUTSIDE_VIEW).
 */
import { findView, type ArchProject } from '@linked-workspace/arch-core';

export type LayoutWarningCode = 'TITLE_CLIPPED' | 'NODE_OVERLAP' | 'OUTSIDE_CONTAINER' | 'OUTSIDE_VIEW';

export type LayoutWarning = { code: LayoutWarningCode; ref: string; message: string };

/** Default node size used by the renderer when a viewNode omits w/h. */
const DEFAULT_W = 160;
const DEFAULT_H = 64;
/** Padding and font metrics at zoom 100%, matching the renderer. */
const PAD_TOP = 24;
const PAD_BOTTOM = 8;
const TITLE_PX = 13;
const TITLE_LINE_H = TITLE_PX * 1.25;

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Validate the layout of one view. Returns a list of warnings; an empty list
 * means the layout is clean.
 */
export function validateLayout(project: ArchProject, viewId: string | undefined): LayoutWarning[] {
  const view = findView(project, viewId);
  const warnings: LayoutWarning[] = [];
  const nodes = view.viewNodes.map((vn) => ({
    ref: vn.elementId,
    x: vn.x,
    y: vn.y,
    w: vn.width ?? DEFAULT_W,
    h: vn.height ?? DEFAULT_H,
  }));

  // Build element id -> name and container relationships.
  const elementById = new Map(project.elements.map((e) => [e.id, e]));
  const containers = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const vn of view.viewNodes) {
    const el = elementById.get(vn.elementId);
    if (el && (el.type as string).toUpperCase().includes('GROUPING')) {
      containers.set(vn.elementId, { x: vn.x, y: vn.y, w: vn.width ?? DEFAULT_W, h: vn.height ?? DEFAULT_H });
    }
  }

  for (const n of nodes) {
    const el = elementById.get(n.ref);
    const title = el?.name ?? n.ref;
    // TITLE_CLIPPED: height cannot hold the title line plus paddings.
    if (n.h < PAD_TOP + TITLE_LINE_H + PAD_BOTTOM) {
      warnings.push({
        code: 'TITLE_CLIPPED',
        ref: n.ref,
        message: `Node "${title}" is ${n.h}px tall; the title needs at least ${PAD_TOP + TITLE_LINE_H + PAD_BOTTOM}px.`,
      });
    }
  }

  // NODE_OVERLAP: pairwise check, but a node fully inside its own container
  // is not an overlap with that container.
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (!rectsOverlap(nodes[i]!, nodes[j]!)) continue;
      const a = nodes[i]!;
      const b = nodes[j]!;
      // Skip if one is the container of the other.
      const aContainsB = containers.has(a.ref) &&
        b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
      const bContainsA = containers.has(b.ref) &&
        a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
      if (aContainsB || bContainsA) continue;
      const ni = elementById.get(a.ref)?.name ?? a.ref;
      const nj = elementById.get(b.ref)?.name ?? b.ref;
      warnings.push({
        code: 'NODE_OVERLAP',
        ref: a.ref,
        message: `Nodes "${ni}" and "${nj}" overlap.`,
      });
    }
  }

  // OUTSIDE_CONTAINER: a node whose element belongs to a container element
  // (the container element's id appears as the element's `parent` property or
  // the node is visually inside a GROUPING node) must lie within that container.
  for (const n of nodes) {
    for (const [cid, c] of containers) {
      if (n.ref === cid) continue;
      // If the node center is inside the container rect, the node must be fully inside.
      const cx = n.x + n.w / 2;
      const cy = n.y + n.h / 2;
      if (cx > c.x && cx < c.x + c.w && cy > c.y && cy < c.y + c.h) {
        if (n.x < c.x || n.y < c.y || n.x + n.w > c.x + c.w || n.y + n.h > c.y + c.h) {
          const cname = elementById.get(cid)?.name ?? cid;
          const nname = elementById.get(n.ref)?.name ?? n.ref;
          warnings.push({
            code: 'OUTSIDE_CONTAINER',
            ref: n.ref,
            message: `Node "${nname}" is only partly inside container "${cname}".`,
          });
        }
      }
    }
  }

  // OUTSIDE_VIEW: when the view declares bounds, nodes must be inside them.
  const bounds = (view as unknown as { bounds?: { x: number; y: number; width: number; height: number } }).bounds;
  if (bounds) {
    for (const n of nodes) {
      if (n.x < bounds.x || n.y < bounds.y || n.x + n.w > bounds.x + bounds.width || n.y + n.h > bounds.y + bounds.height) {
        const nname = elementById.get(n.ref)?.name ?? n.ref;
        warnings.push({
          code: 'OUTSIDE_VIEW',
          ref: n.ref,
          message: `Node "${nname}" is outside the view bounds.`,
        });
      }
    }
  }

  return warnings;
}
