// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P8.1 + P8.6 (design section F, tasks 8.1 and 8.6, ADR-022 step 5):
 * wiring of the profile-selected `EdgeRouter` into the render pipeline.
 *
 * - Router registry (AC-52 / PRF-6): maps a router id to an {@link EdgeRouter}
 *   implementation. The presentation profile selects the id through
 *   `profile.edges.router` (arch-core L2); when the profile sets none, the
 *   section-F grid router ({@link GRID_ROUTER_ID}) applies. Canvas drawing,
 *   hit testing and PNG/SVG export all resolve the router through the profile
 *   because the routes are computed once, at view-resolver level, and attached
 *   to each `RenderEdge` as the optional in-memory `routed` field.
 *
 * - Caching (P8.1): routes are memoized per router id by an edge geometry
 *   signature (edge id + endpoint node rects + handles + waypoints + routing
 *   style + label). Re-resolving a spec where only node X moved recomputes
 *   only the edges whose signature changed; every other edge reuses its
 *   memoized route byte-identically. Known, designed limitation (design
 *   section F: "a node drag recomputes only the edges touching moved nodes"):
 *   the signature is edge-local, so a moved obstacle node does not invalidate
 *   edges that do not touch it, and an incremental re-route spreads ports
 *   only among the re-routed subset. Separately, the whole per-router memo is
 *   cleared whenever the spec's node-id set changes (room switch, node
 *   add/delete), because memoized routes were computed against a different
 *   obstacle context and must not leak across documents.
 *
 * Semantics preserved (design section F / task requirement): manual edges
 * (waypoints) are never rerouted - their legacy attach-point polyline is
 * attached directly without calling the router; straight edges bypass the
 * grid search inside the router (one segment); self-loops and edges with a
 * missing endpoint keep the legacy per-edge path (no `routed` attached).
 *
 * The attached `RoutedEdge` objects are shared between spec revisions through
 * the memo: treat them as immutable.
 */
import type { PresentationProfile, RenderEdge, RenderNode, RenderView } from '@linked-workspace/arch-core';
import { NODE_HEIGHT, NODE_WIDTH } from './constants.js';
import { attachWorld } from './edge-geometry.js';
import {
  GRID_ROUTER_ID,
  createEdgeRouter,
  type EdgeRouter,
  type RoutedEdge,
  type RouterEdge,
  type RouterInput,
  type RouterNode,
  type RouterRect,
} from './edge-router.js';
import { facingHandleIds } from './handles.js';

/** Router id the renderer falls back to when the profile selects none (or an unknown id). */
export const DEFAULT_EDGE_ROUTER_ID = GRID_ROUTER_ID;

const registry = new Map<string, EdgeRouter>();

/** Register a router implementation under its id (replaces any previous entry). */
export function registerEdgeRouter(router: EdgeRouter): void {
  registry.set(router.id, router);
}

/** Remove a router id from the registry (test cleanup). Returns true when it existed. */
export function unregisterEdgeRouter(id: string): boolean {
  return registry.delete(id);
}

/** Ids of all registered routers, sorted. */
export function listEdgeRouterIds(): string[] {
  return [...registry.keys()].sort();
}

/**
 * The router a render pass uses: the profile's `edges.router` id, else the
 * default grid router. An unknown id falls back leniently to the default.
 */
export function resolveEdgeRouter(profile?: PresentationProfile): EdgeRouter {
  const id = profile?.edges?.router ?? DEFAULT_EDGE_ROUTER_ID;
  const selected = registry.get(id);
  if (selected) return selected;
  return registry.get(DEFAULT_EDGE_ROUTER_ID) ?? createEdgeRouter();
}

// The built-in section-F grid router is the default implementation.
registerEdgeRouter(createEdgeRouter());

/** Cap on memoized routes per router id; exceeding it clears that memo (correct, just recomputes). */
const ROUTE_MEMO_CAP = 16384;

/**
 * Per-router memo: composite key `edgeId + NUL + signature` -> routed result,
 * plus the node-id set the memo was computed against. The node set is the
 * obstacle context: when it changes (room switch, node add/delete) every
 * memoized route was computed against different obstacles, so the memo is
 * cleared. A plain node drag keeps the node set identical, so the P8.1
 * per-edge selectivity is preserved.
 */
type RouterMemo = { routes: Map<string, RoutedEdge>; nodeSetKey: string };
const memoByRouter = new Map<string, RouterMemo>();

function memoFor(routerId: string): RouterMemo {
  let entry = memoByRouter.get(routerId);
  if (!entry) {
    entry = { routes: new Map(), nodeSetKey: '' };
    memoByRouter.set(routerId, entry);
  }
  return entry;
}

function nodeRect(node: RenderNode): RouterRect {
  return { x: node.x, y: node.y, w: node.width ?? NODE_WIDTH, h: node.height ?? NODE_HEIGHT };
}

/**
 * Edge geometry signature for the per-edge memo (P8.1): edge id + endpoint
 * node rects + handles + waypoints + routing style + label (the label feeds
 * the router label rectangle). Deliberately edge-local so a node drag
 * recomputes only the edges touching the moved node.
 */
function edgeGeometrySignature(edge: RenderEdge, source: RenderNode, target: RenderNode): string {
  const rect = (n: RenderNode): string =>
    `${n.x},${n.y},${n.width ?? NODE_WIDTH},${n.height ?? NODE_HEIGHT}`;
  const waypoints = (edge.waypoints ?? []).map((p) => `${p.x},${p.y}`).join(';');
  return [
    edge.id,
    rect(source),
    rect(target),
    edge.sourceHandle ?? '',
    edge.targetHandle ?? '',
    edge.routing ?? '',
    edge.routingMode ?? '',
    waypoints,
    edge.label ?? '',
  ].join('|');
}

/**
 * Manual edge attachment: byte-identical to the legacy waypoint path
 * (edge-geometry `computeWaypointPath`) - the same `attachWorld` resolution
 * for the end points and the stored waypoints verbatim. The router is never
 * called for manual edges; they keep the legacy label placement (labelRect
 * stays null).
 */
function manualRoutedEdge(edge: RenderEdge, source: RenderNode, target: RenderNode): RoutedEdge {
  const facing = facingHandleIds(source, target);
  const src = attachWorld(source, edge.sourceHandle, facing.sourceHandle);
  const tgt = attachWorld(target, edge.targetHandle, facing.targetHandle);
  const points = [
    { x: src.x, y: src.y },
    ...(edge.waypoints ?? []).map((p) => ({ x: p.x, y: p.y })),
    { x: tgt.x, y: tgt.y },
  ];
  return {
    id: edge.id,
    points,
    sourcePort: points[0]!,
    targetPort: points[points.length - 1]!,
    labelRect: null,
    manual: true,
    style: edge.routing === 'straight' ? 'straight' : 'orthogonal',
  };
}

/** Router input edge for an automatic edge: sides resolve like the legacy attach points. */
function toRouterEdge(edge: RenderEdge, source: RenderNode, target: RenderNode): RouterEdge {
  const facing = facingHandleIds(source, target);
  const src = attachWorld(source, edge.sourceHandle, facing.sourceHandle);
  const tgt = attachWorld(target, edge.targetHandle, facing.targetHandle);
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceSide: src.side,
    targetSide: tgt.side,
    style: edge.routing === 'straight' ? 'straight' : 'orthogonal',
    label: edge.label,
  };
}

/**
 * Compute and attach routed geometry for every routable edge of `spec` with
 * the profile-selected router (P8.6). Called by the view resolver
 * (`resolveRenderModelForView`) so canvas drawing, hit testing and export all
 * read the same attached routes; also exported for hand-built specs.
 *
 * Edits `spec.edges[i].routed` in place (in-memory only; the write paths pick
 * their fields explicitly and never persist it).
 */
export function attachRoutedEdges(spec: RenderView, profile?: PresentationProfile): void {
  routeSpecEdges(spec, resolveEdgeRouter(profile));
}

/**
 * Attach routes computed by `router` to the edges of `spec`, reusing memoized
 * results whose edge geometry signature is unchanged (P8.1).
 */
export function routeSpecEdges(spec: RenderView, router: EdgeRouter): void {
  const nodeById = new Map(spec.nodes.map((n) => [n.id, n]));
  const entry = memoFor(router.id);
  const memo = entry.routes;
  // Obstacle-context invalidation: a different node-id set means every
  // memoized route was computed against different obstacles (room switch,
  // node add/delete), so none of them may be reused.
  const nodeSetKey = spec.nodes.map((n) => n.id).sort().join('\u0001');
  if (entry.nodeSetKey !== nodeSetKey) {
    memo.clear();
    entry.nodeSetKey = nodeSetKey;
  }
  const pending = new Map<string, { edge: RenderEdge; routerEdge: RouterEdge; signature: string }>();

  for (const edge of spec.edges) {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    // Self-loops and dangling ends keep the legacy per-edge path.
    if (!source || !target || edge.source === edge.target) continue;
    // Manual routes are never rerouted.
    if (edge.routingMode === 'manual' && (edge.waypoints?.length ?? 0) > 0) {
      edge.routed = manualRoutedEdge(edge, source, target);
      continue;
    }
    const signature = edgeGeometrySignature(edge, source, target);
    const hit = memo.get(`${edge.id}\u0000${signature}`);
    if (hit) {
      edge.routed = hit;
      continue;
    }
    pending.set(edge.id, { edge, routerEdge: toRouterEdge(edge, source, target), signature });
  }

  if (pending.size === 0) return;

  // Router input: every regular node, plus any container/group frame that is
  // itself an edge endpoint. Frames travel as obstacles so the router can
  // ignore the frame that contains an edge's own endpoint (design section F).
  const endpointIds = new Set<string>();
  for (const p of pending.values()) {
    endpointIds.add(p.edge.source);
    endpointIds.add(p.edge.target);
  }
  const nodes: RouterNode[] = [];
  const obstacles: RouterRect[] = [];
  for (const n of spec.nodes) {
    const rect = nodeRect(n);
    if (n.type === 'GROUPING') {
      obstacles.push(rect);
      if (endpointIds.has(n.id)) nodes.push({ id: n.id, rect });
    } else {
      nodes.push({ id: n.id, rect });
    }
  }
  const input: RouterInput = {
    nodes,
    obstacles,
    edges: [...pending.values()].map((p) => p.routerEdge),
  };

  let routed: RoutedEdge[];
  try {
    routed = router.route(input);
  } catch {
    // A router failure must not take the canvas down: the pending edges stay
    // unrouted and fall back to the legacy per-edge path.
    return;
  }
  for (const r of routed) {
    const p = pending.get(r.id);
    if (!p) continue;
    if (memo.size >= ROUTE_MEMO_CAP) memo.clear();
    memo.set(`${r.id}\u0000${p.signature}`, r);
    p.edge.routed = r;
  }
}
