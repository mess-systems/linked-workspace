// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Layout validation (lw-chg-011-layout-validation-and-placement,
 * LW-FR-RND-011): validateLayout(project, viewId) returns warnings for
 * nodes too small for their title (TITLE_CLIPPED), overlapping nodes
 * (NODE_OVERLAP), nodes outside their container (OUTSIDE_CONTAINER) and
 * nodes outside the view bounds (OUTSIDE_VIEW).
 *
 * Containers are view.containers[] plus GROUPING view nodes, which is how
 * the cloud template nests regions, networks, zones and subnets.
 */
import { findView, type ArchProject } from '@linked-workspace/arch-core';

export type LayoutWarningCode = 'TITLE_CLIPPED' | 'NODE_OVERLAP' | 'OUTSIDE_CONTAINER' | 'OUTSIDE_VIEW' | 'LABEL_CLIPPED' | 'LABEL_COLLISION';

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

  const elementById = new Map(project.elements.map((e) => [e.id, e]));
  const groupingIds = new Set(
    project.elements.filter((e) => e.type === 'GROUPING').map((e) => e.id),
  );

  // Spec containers, plus GROUPING view nodes (the nesting the cloud template draws).
  const specIds = new Set((view.containers ?? []).map((c) => c.id));
  const containers = [
    ...(view.containers ?? []).map((c) => ({
      id: c.id,
      label: c.label,
      x: c.x,
      y: c.y,
      w: c.width,
      h: c.height,
    })),
    ...nodes
      .filter((n) => groupingIds.has(n.ref) && !specIds.has(n.ref))
      .map((n) => ({
        id: n.ref,
        label: elementById.get(n.ref)?.name ?? n.ref,
        x: n.x,
        y: n.y,
        w: n.w,
        h: n.h,
      })),
  ];
  const containerNodeIds = new Set(containers.map((c) => c.id));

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

  // NODE_OVERLAP: pairwise check. A container that fully contains a node is
  // not an overlap with that node. Sibling overlaps still count.
  const fullyContains = (
    outer: { x: number; y: number; w: number; h: number },
    inner: { x: number; y: number; w: number; h: number },
  ) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (!rectsOverlap(nodes[i]!, nodes[j]!)) continue;
      const a = nodes[i]!;
      const b = nodes[j]!;
      const aIsContainer = containerNodeIds.has(a.ref);
      const bIsContainer = containerNodeIds.has(b.ref);
      if (aIsContainer && fullyContains(a, b)) continue;
      if (bIsContainer && fullyContains(b, a)) continue;
      // A frame overlapping a node is the container relationship, not two peers.
      if (aIsContainer !== bIsContainer) continue;
      const ni = elementById.get(a.ref)?.name ?? a.ref;
      const nj = elementById.get(b.ref)?.name ?? b.ref;
      warnings.push({
        code: 'NODE_OVERLAP',
        ref: a.ref,
        message: `Nodes "${ni}" and "${nj}" overlap.`,
      });
    }
  }

  // OUTSIDE_CONTAINER: when a node's center sits in one or more frames, it must
  // be fully inside at least one of them (its parent). A node that only clips
  // a nested frame while staying inside a larger one is not outside.
  for (const n of nodes) {
    const cx = n.x + n.w / 2;
    const cy = n.y + n.h / 2;
    const hosts = containers.filter((c) => {
      if (n.ref === c.id) return false;
      if (n.w * n.h >= c.w * c.h) return false;
      return cx > c.x && cx < c.x + c.w && cy > c.y && cy < c.y + c.h;
    });
    if (hosts.length === 0) continue;
    const insideSome = hosts.some((c) => fullyContains(c, n));
    if (insideSome) continue;
    const tightest = hosts.reduce((best, c) => (c.w * c.h < best.w * best.h ? c : best));
    const nname = elementById.get(n.ref)?.name ?? n.ref;
    warnings.push({
      code: 'OUTSIDE_CONTAINER',
      ref: n.ref,
      message: `Node "${nname}" is only partly inside container "${tightest.label}".`,
    });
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

  // lw-chg-033 P4/E5: edge-label warnings. Labels are placed at the midpoint
  // of each viewEdge; LABEL_CLIPPED when the label would extend outside the
  // view bounds, LABEL_COLLISION when two labels overlap.
  const relById = new Map(project.relations.map((r) => [r.id, r]));
  const nodeById = new Map(nodes.map((n) => [n.ref, n]));
  const labelRects: { ref: string; x: number; y: number; w: number; h: number }[] = [];
  const LABEL_W = 80;
  const LABEL_H = 16;
  for (const ve of view.viewEdges) {
    const rel = relById.get(ve.relationId);
    if (!rel) continue;
    const src = nodeById.get(rel.source);
    const tgt = nodeById.get(rel.target);
    if (!src || !tgt) continue;
    const lx = (src.x + src.w / 2 + tgt.x + tgt.w / 2) / 2 - LABEL_W / 2;
    const ly = (src.y + src.h / 2 + tgt.y + tgt.h / 2) / 2 - LABEL_H / 2;
    const labelRef = ve.relationId;
    if (bounds && (lx < bounds.x || ly < bounds.y || lx + LABEL_W > bounds.x + bounds.width || ly + LABEL_H > bounds.y + bounds.height)) {
      warnings.push({
        code: 'LABEL_CLIPPED',
        ref: labelRef,
        message: `Edge label for relation "${labelRef}" is clipped by the view bounds.`,
      });
    }
    labelRects.push({ ref: labelRef, x: lx, y: ly, w: LABEL_W, h: LABEL_H });
  }
  for (let i = 0; i < labelRects.length; i++) {
    for (let j = i + 1; j < labelRects.length; j++) {
      if (rectsOverlap(labelRects[i]!, labelRects[j]!)) {
        warnings.push({
          code: 'LABEL_COLLISION',
          ref: labelRects[i]!.ref,
          message: `Edge labels for "${labelRects[i]!.ref}" and "${labelRects[j]!.ref}" collide.`,
        });
      }
    }
  }

  return warnings;
}
