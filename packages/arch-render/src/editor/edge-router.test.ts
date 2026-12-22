// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P8 router tests (design section F, tasks 8.2-8.7).
 *
 * Acceptance markers: [lw-chg-032-canvas-edges-palette-presentation/AC-n].
 * AC-12 port spreading, AC-13 obstacle avoidance, AC-14 reciprocal lanes,
 * AC-15 collision-free labels, AC-18 manual routes never rerouted, plus the
 * task 8.7 quality checks on a synthetic fixture (zero segments inside
 * nodes, port gaps, zero label overlaps, route count, time budget).
 * EDGE-RTE-8 marks the rounded-corner drawing helper (task 8.5).
 */
import { describe, expect, it } from 'vitest';
import {
  AUTOMATIC_PORT_CORNER_GUTTER,
  BYPASS_CLEARANCE,
  READABLE_PORT_GAP,
  ROUTE_SEPARATION,
  ROUNDED_CORNER_RADIUS,
  routeEdges,
  roundedCornerPath,
  type RoutedEdge,
  type RouterEdge,
  type RouterInput,
  type RouterNode,
  type RouterPoint,
  type RouterRect,
} from './edge-router.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

// Upper bound on one full routeEdges() pass over the quality fixture
// (64 nodes, 122 edges); raising it weakens the check — optimize the router,
// never raise the budget.
// @threshold max
const ROUTER_TIME_BUDGET_MS = 5000; // @threshold max

const EPS = 1e-9;

type Seg = { ax: number; ay: number; bx: number; by: number };

function node(id: string, x: number, y: number, w = 180, h = 80): RouterNode {
  return { id, rect: { x, y, w, h } };
}

function edge(partial: RouterEdge): RouterEdge {
  return partial;
}

// --- geometry helpers (test-local mirrors of the router's strict semantics) ---

function openAxisInterval(p: number, d: number, lo: number, hi: number): [number, number] | null {
  if (Math.abs(d) < 1e-12) return p > lo && p < hi ? [0, 1] : null;
  let t1 = (lo - p) / d;
  let t2 = (hi - p) / d;
  if (t1 > t2) {
    const tmp = t1;
    t1 = t2;
    t2 = tmp;
  }
  const a = Math.max(0, t1);
  const b = Math.min(1, t2);
  return b - a > EPS ? [a, b] : null;
}

/** True when the segment has at least one point strictly inside the rectangle. */
function segmentIntersectsRectStrict(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: RouterRect,
): boolean {
  const ix = openAxisInterval(ax, bx - ax, r.x, r.x + r.w);
  if (!ix) return false;
  const iy = openAxisInterval(ay, by - ay, r.y, r.y + r.h);
  if (!iy) return false;
  return Math.min(ix[1], iy[1]) - Math.max(ix[0], iy[0]) > EPS;
}

/** Liang-Barsky: true when the segment touches the closed rectangle. */
function segmentIntersectsRectClosed(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: RouterRect,
): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const p = [-dx, dx, -dy, dy];
  const q = [ax - r.x, r.x + r.w - ax, ay - r.y, r.y + r.h - ay];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]!) < 1e-12) {
      if (q[i]! < 0) return false;
      continue;
    }
    const t = q[i]! / p[i]!;
    if (p[i]! < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return true;
}

function rectsOverlapStrict(a: RouterRect, b: RouterRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function pointSegDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointRectDistance(px: number, py: number, r: RouterRect): number {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
  return Math.hypot(dx, dy);
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segSegDistance(a: Seg, b: Seg): number {
  const d1 = orient(b.ax, b.ay, b.bx, b.by, a.ax, a.ay);
  const d2 = orient(b.ax, b.ay, b.bx, b.by, a.bx, a.by);
  const d3 = orient(a.ax, a.ay, a.bx, a.by, b.ax, b.ay);
  const d4 = orient(a.ax, a.ay, a.bx, a.by, b.bx, b.by);
  const cross = ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  if (cross) return 0;
  return Math.min(
    pointSegDistance(a.ax, a.ay, b.ax, b.ay, b.bx, b.by),
    pointSegDistance(a.bx, a.by, b.ax, b.ay, b.bx, b.by),
    pointSegDistance(b.ax, b.ay, a.ax, a.ay, a.bx, a.by),
    pointSegDistance(b.bx, b.by, a.ax, a.ay, a.bx, a.by),
  );
}

/** Minimum distance between a segment and a rectangle (0 when they touch). */
function segRectDistance(ax: number, ay: number, bx: number, by: number, r: RouterRect): number {
  if (segmentIntersectsRectClosed(ax, ay, bx, by, r)) return 0;
  let d = Math.min(pointRectDistance(ax, ay, r), pointRectDistance(bx, by, r));
  const corners: [number, number][] = [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x, r.y + r.h],
    [r.x + r.w, r.y + r.h],
  ];
  for (const [cx, cy] of corners) {
    d = Math.min(d, pointSegDistance(cx, cy, ax, ay, bx, by));
  }
  return d;
}

function routeSegments(route: RoutedEdge): Seg[] {
  const segs: Seg[] = [];
  for (let i = 0; i < route.points.length - 1; i++) {
    const a = route.points[i]!;
    const b = route.points[i + 1]!;
    segs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
  }
  return segs;
}

function routeMinDistance(a: RoutedEdge, b: RoutedEdge): number {
  let min = Infinity;
  for (const sa of routeSegments(a)) {
    for (const sb of routeSegments(b)) {
      min = Math.min(min, segSegDistance(sa, sb));
    }
  }
  return min;
}

function routeIntersectsRect(route: RoutedEdge, r: RouterRect): boolean {
  return routeSegments(route).some((s) => segmentIntersectsRectStrict(s.ax, s.ay, s.bx, s.by, r));
}

function rectRouteDistance(r: RouterRect, route: RoutedEdge): number {
  let min = Infinity;
  for (const s of routeSegments(route)) {
    min = Math.min(min, segRectDistance(s.ax, s.ay, s.bx, s.by, r));
  }
  return min;
}

// --- acceptance tests ---

describe('edge router acceptance scenarios', () => {
  it(`[${CHANGE}/AC-12] port spreading: three edges entering the same side end at three different, ordered points with the minimum gap`, () => {
    const input: RouterInput = {
      nodes: [node('x', 400, 100), node('s1', 100, 0, 120, 60), node('s2', 100, 200, 120, 60), node('s3', 100, 400, 120, 60)],
      edges: [
        edge({ id: 'e1', source: 's1', target: 'x', sourceSide: 'e', targetSide: 'w' }),
        edge({ id: 'e2', source: 's2', target: 'x', sourceSide: 'e', targetSide: 'w' }),
        edge({ id: 'e3', source: 's3', target: 'x', sourceSide: 'e', targetSide: 'w' }),
      ],
    };
    const routes = routeEdges(input);
    expect(routes).toHaveLength(3);
    const byId = new Map(routes.map((r) => [r.id, r]));
    const ports = ['e1', 'e2', 'e3'].map((id) => byId.get(id)!.targetPort);

    // All three ports sit on the west side of x, inside the corner gutter.
    for (const p of ports) {
      expect(p.x).toBe(400);
      expect(p.y).toBeGreaterThanOrEqual(100 + AUTOMATIC_PORT_CORNER_GUTTER - EPS);
      expect(p.y).toBeLessThanOrEqual(180 - AUTOMATIC_PORT_CORNER_GUTTER + EPS);
    }
    // Three different points.
    expect(new Set(ports.map((p) => `${p.x},${p.y}`)).size).toBe(3);
    // Minimum gap between neighbouring ports.
    const ys = ports.map((p) => p.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) {
      expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(READABLE_PORT_GAP - EPS);
    }
    // Ordered by the position of the other end (source centre y: 30 < 230 < 430)
    // so the routes do not cross each other.
    expect(ports[0]!.y).toBeLessThan(ports[1]!.y);
    expect(ports[1]!.y).toBeLessThan(ports[2]!.y);
    // Each route ends exactly at its spread port.
    for (const id of ['e1', 'e2', 'e3']) {
      const route = byId.get(id)!;
      expect(route.points[route.points.length - 1]).toEqual(route.targetPort);
      expect(route.points[0]).toEqual(route.sourcePort);
    }
  });

  it(`[${CHANGE}/AC-13] obstacle avoidance: an automatic edge is routed around a node rectangle with clearance`, () => {
    const a = node('a', 0, 0);
    const b = node('b', 500, 100);
    const c = node('c', 300, 20, 120, 100);
    const input: RouterInput = {
      nodes: [a, b, c],
      edges: [edge({ id: 'e1', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w' })],
    };
    // Fixture sanity: the naive mid-X elbow (ports (180,40) -> (500,140)) passes through c.
    const midX = (180 + 500) / 2;
    expect(segmentIntersectsRectStrict(midX, 40, midX, 140, c.rect)).toBe(true);

    const routes = routeEdges(input);
    expect(routes).toHaveLength(1);
    const route = routes[0]!;
    expect(route.points.length).toBeGreaterThanOrEqual(2);
    expect(route.points[0]).toEqual(route.sourcePort);
    expect(route.points[route.points.length - 1]).toEqual(route.targetPort);

    for (let i = 0; i < route.points.length - 1; i++) {
      const p = route.points[i]!;
      const q = route.points[i + 1]!;
      // Clearance from the obstacle node.
      expect(segRectDistance(p.x, p.y, q.x, q.y, c.rect)).toBeGreaterThanOrEqual(BYPASS_CLEARANCE - 1e-6);
      // No segment interior inside any node rectangle (endpoints included).
      for (const n of [a, b, c]) {
        expect(segmentIntersectsRectStrict(p.x, p.y, q.x, q.y, n.rect)).toBe(false);
      }
    }
  });

  it(`[${CHANGE}/AC-14] reciprocal edges A->B and B->A come out as two parallel, separated lanes`, () => {
    const input: RouterInput = {
      nodes: [node('a', 0, 0), node('b', 400, 0)],
      edges: [
        edge({ id: 'e1', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w' }),
        edge({ id: 'e2', source: 'b', target: 'a', sourceSide: 'w', targetSide: 'e' }),
      ],
    };
    const routes = routeEdges(input);
    expect(routes).toHaveLength(2);
    const [r1, r2] = routes as [RoutedEdge, RoutedEdge];

    // Separate ports on the shared sides (A.e and B.w each carry both edges).
    expect(r1.sourcePort).not.toEqual(r2.targetPort);
    expect(Math.abs(r1.sourcePort.y - r2.targetPort.y)).toBeGreaterThanOrEqual(READABLE_PORT_GAP - EPS);
    expect(Math.abs(r1.targetPort.y - r2.sourcePort.y)).toBeGreaterThanOrEqual(READABLE_PORT_GAP - EPS);

    // Parallel lines: each route is a single horizontal lane.
    for (const r of [r1, r2]) {
      expect(new Set(r.points.map((p) => p.y)).size).toBe(1);
    }
    // Separated lanes: the router keeps already routed segments apart, and in
    // this fixture the lanes sit a full port gap apart.
    expect(routeMinDistance(r1, r2)).toBeGreaterThanOrEqual(ROUTE_SEPARATION - EPS);
    expect(routeMinDistance(r1, r2)).toBeGreaterThanOrEqual(READABLE_PORT_GAP - EPS);
  });

  it(`[${CHANGE}/AC-15] collision-free label placement: labels avoid nodes, other labels and other routes`, () => {
    const a = node('a', 0, 0);
    const b = node('b', 500, 0);
    const d = node('d', 330, 57, 120, 80);
    const input: RouterInput = {
      nodes: [a, b, d],
      edges: [
        edge({ id: 'e1', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w', label: 'alpha', labelSize: { w: 60, h: 16 } }),
        edge({ id: 'e2', source: 'b', target: 'a', sourceSide: 'w', targetSide: 'e', label: 'beta', labelSize: { w: 60, h: 16 } }),
      ],
    };
    // Fixture sanity: the first candidate below e1's route midpoint would cover node d.
    expect(rectsOverlapStrict({ x: 310, y: 44, w: 60, h: 16 }, d.rect)).toBe(true);

    const routes = routeEdges(input);
    const r1 = routes[0]!;
    const r2 = routes[1]!;
    expect(r1.labelRect).not.toBeNull();
    expect(r2.labelRect).not.toBeNull();
    const labels = [r1.labelRect!, r2.labelRect!];

    // Zero overlaps with node rectangles and with each other.
    for (const label of labels) {
      for (const n of [a, b, d]) {
        expect(rectsOverlapStrict(label, n.rect)).toBe(false);
      }
    }
    expect(rectsOverlapStrict(labels[0]!, labels[1]!)).toBe(false);
    // Zero intersections with the other edge's route.
    expect(routeIntersectsRect(r2, labels[0]!)).toBe(false);
    expect(routeIntersectsRect(r1, labels[1]!)).toBe(false);
    // The blocked spot was avoided: e1's label moved to the clear side of its route.
    expect(labels[0]!.y + labels[0]!.h).toBeLessThanOrEqual(r1.sourcePort.y);
    // Labels stay next to their own edge.
    expect(rectRouteDistance(labels[0]!, r1)).toBeLessThanOrEqual(80);
    expect(rectRouteDistance(labels[1]!, r2)).toBeLessThanOrEqual(80);
  });

  it(`[${CHANGE}/AC-18] manual routes are never rerouted: waypoints come out unchanged`, () => {
    const obstacle = node('obstacle', 240, 100, 120, 60);
    const waypoints = [
      { x: 250, y: 120 },
      { x: 350, y: 120 },
    ];
    const input: RouterInput = {
      nodes: [node('a', 0, 0), node('b', 400, 0), obstacle],
      edges: [
        edge({ id: 'e1', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w' }),
        edge({ id: 'e2', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w' }),
        edge({ id: 'm1', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w', manual: true, waypoints }),
      ],
    };
    // Fixture sanity: the manual route really crosses the obstacle node.
    expect(segmentIntersectsRectStrict(180, 40, 250, 120, obstacle.rect)).toBe(true);

    const routes = routeEdges(input);
    expect(routes).toHaveLength(3);
    const manual = routes[2]!;
    expect(manual.manual).toBe(true);
    // Side-centre ports plus the stored waypoints verbatim, obstacle ignored.
    expect(manual.points).toEqual([
      { x: 180, y: 40 },
      { x: 250, y: 120 },
      { x: 350, y: 120 },
      { x: 400, y: 40 },
    ]);
    expect(manual.sourcePort).toEqual({ x: 180, y: 40 });
    expect(manual.targetPort).toEqual({ x: 400, y: 40 });
    // The automatic edges on the same sides were spread and routed instead.
    expect(routes[0]!.points).not.toEqual(manual.points);
    expect(routes[1]!.points).not.toEqual(manual.points);
  });

  it(`[${CHANGE}/EDGE-RTE-8] rounded corners (radius 8) are a pure drawing helper on the polyline`, () => {
    expect(ROUNDED_CORNER_RADIUS).toBe(8);
    const commands = roundedCornerPath([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);
    expect(commands[0]).toEqual({ kind: 'move', to: { x: 0, y: 0 } });
    expect(commands).toContainEqual({ kind: 'line', to: { x: 92, y: 0 } });
    expect(commands).toContainEqual({ kind: 'quadratic', control: { x: 100, y: 0 }, to: { x: 100, y: 8 } });
    expect(commands[commands.length - 1]).toEqual({ kind: 'line', to: { x: 100, y: 100 } });
    // Colinear points produce plain lines, no curves.
    const straight = roundedCornerPath([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
    ]);
    expect(straight.every((c) => c.kind !== 'quadratic')).toBe(true);
  });
});

// --- task 8.7 quality checks on a synthetic fixture ---

type QualityFixture = {
  input: RouterInput;
  nodeRects: RouterRect[];
  frame: RouterRect;
};

/** 8x8 jittered grid (64 nodes), 122 edges, one group frame in a corridor. */
function buildQualityFixture(): QualityFixture {
  const COLS = 8;
  const ROWS = 8;
  const PITCH_X = 300;
  const PITCH_Y = 220;
  const nodes: RouterNode[] = [];
  const nodeRects: RouterRect[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const jx = (((r * 7 + c * 3) % 5) - 2) * 6;
      const jy = (((r * 5 + c * 11) % 5) - 2) * 6;
      const rect = { x: c * PITCH_X + jx, y: r * PITCH_Y + jy, w: 180, h: 80 };
      nodes.push({ id: `n${r}${c}`, rect });
      nodeRects.push(rect);
    }
  }
  // Group frame sitting in a corridor; it contains no node.
  const frame = { x: 810, y: 745, w: 60, h: 40 };
  const edges: RouterEdge[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c + 1 < COLS) {
        edges.push(edge({ id: `r${r}${c}`, source: `n${r}${c}`, target: `n${r}${c + 1}`, sourceSide: 'e', targetSide: 'w' }));
      }
      if (r + 1 < ROWS) {
        edges.push(edge({ id: `d${r}${c}`, source: `n${r}${c}`, target: `n${r + 1}${c}`, sourceSide: 's', targetSide: 'n' }));
      }
    }
    edges.push(edge({ id: `long${r}`, source: `n${r}0`, target: `n${r}7`, sourceSide: 'e', targetSide: 'w' }));
  }
  edges.push(edge({ id: 'straight0', source: 'n00', target: 'n01', sourceSide: 'e', targetSide: 'w', style: 'straight' }));
  edges.push(
    edge({
      id: 'manual0',
      source: 'n70',
      target: 'n77',
      sourceSide: 's',
      targetSide: 's',
      manual: true,
      waypoints: [
        { x: 300, y: 1700 },
        { x: 2100, y: 1700 },
      ],
    }),
  );
  edges.forEach((e, i) => {
    if (i % 10 === 0) {
      e.label = `L${i}`;
      e.labelSize = { w: 50, h: 16 };
    }
  });
  return { input: { nodes, obstacles: [frame], edges }, nodeRects, frame };
}

describe('quality fixture (synthetic 8x8 grid: 64 nodes, 122 edges)', () => {
  let cached: { fixture: QualityFixture; routes: RoutedEdge[] } | null = null;
  const qualityRun = (): { fixture: QualityFixture; routes: RoutedEdge[] } => {
    if (!cached) {
      const fixture = buildQualityFixture();
      cached = { fixture, routes: routeEdges(fixture.input) };
    }
    return cached;
  };

  it(`[${CHANGE}/AC-13] zero automatic edge segments inside a node rectangle; route count equals edge count`, () => {
    const { fixture, routes } = qualityRun();
    expect(routes).toHaveLength(fixture.input.edges.length);
    const byId = new Map(fixture.input.edges.map((e) => [e.id, e]));
    for (const route of routes) {
      expect(route.points.length).toBeGreaterThanOrEqual(2);
      const spec = byId.get(route.id)!;
      // Manual routes are user-drawn and never rerouted; everything else is checked.
      if (spec.manual === true) continue;
      for (let i = 0; i < route.points.length - 1; i++) {
        const a = route.points[i]!;
        const b = route.points[i + 1]!;
        for (const rect of fixture.nodeRects) {
          expect(segmentIntersectsRectStrict(a.x, a.y, b.x, b.y, rect)).toBe(false);
        }
      }
    }
  });

  it(`[${CHANGE}/AC-12] minimum gap between ports on every shared side`, () => {
    const { fixture, routes } = qualityRun();
    const byId = new Map(fixture.input.edges.map((e) => [e.id, e]));
    const ports = new Map<string, RouterPoint[]>();
    const push = (key: string, p: RouterPoint): void => {
      const list = ports.get(key);
      if (list) list.push(p);
      else ports.set(key, [p]);
    };
    for (const route of routes) {
      const spec = byId.get(route.id)!;
      if (spec.manual === true) continue;
      push(`${spec.source}|${spec.sourceSide}`, route.sourcePort);
      push(`${spec.target}|${spec.targetSide}`, route.targetPort);
    }
    let sharedSides = 0;
    for (const list of ports.values()) {
      if (list.length < 2) continue;
      sharedSides += 1;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const d = Math.hypot(list[i]!.x - list[j]!.x, list[i]!.y - list[j]!.y);
          expect(d).toBeGreaterThanOrEqual(READABLE_PORT_GAP - EPS);
        }
      }
    }
    expect(sharedSides).toBeGreaterThan(0);
  });

  it(`[${CHANGE}/AC-13] automatic routes keep the bypass clearance from the group frame`, () => {
    const { fixture, routes } = qualityRun();
    const byId = new Map(fixture.input.edges.map((e) => [e.id, e]));
    for (const route of routes) {
      const spec = byId.get(route.id)!;
      if (spec.manual === true || spec.style === 'straight') continue;
      for (const s of routeSegments(route)) {
        expect(segRectDistance(s.ax, s.ay, s.bx, s.by, fixture.frame)).toBeGreaterThanOrEqual(
          BYPASS_CLEARANCE - 1e-6,
        );
      }
    }
  });

  it(`[${CHANGE}/AC-15] zero label overlaps on the fixture`, () => {
    const { fixture, routes } = qualityRun();
    const labels = routes.filter((r) => r.labelRect !== null).map((r) => r.labelRect!);
    expect(labels.length).toBeGreaterThan(0);
    for (let i = 0; i < labels.length; i++) {
      const label = labels[i]!;
      for (const rect of fixture.nodeRects) {
        expect(rectsOverlapStrict(label, rect)).toBe(false);
      }
      expect(rectsOverlapStrict(label, fixture.frame)).toBe(false);
      for (let j = i + 1; j < labels.length; j++) {
        expect(rectsOverlapStrict(label, labels[j]!)).toBe(false);
      }
      for (const route of routes) {
        expect(routeIntersectsRect(route, label)).toBe(false);
      }
    }
  });

  // Quality budget test, deliberately NOT tagged AC-16: AC-16 (incremental
  // recompute on drag, canvas responsiveness) requires the P8.6 wiring into
  // the live canvas, which this pure module does not provide.
  it('router quality: finishes 64 nodes / 122 edges under the stated time budget', () => {
    const fixture = buildQualityFixture();
    const start = performance.now();
    const routes = routeEdges(fixture.input);
    const elapsed = performance.now() - start;
    expect(routes).toHaveLength(fixture.input.edges.length);
    expect(elapsed).toBeLessThanOrEqual(ROUTER_TIME_BUDGET_MS);
  });
});
