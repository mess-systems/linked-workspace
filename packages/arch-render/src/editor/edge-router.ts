// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P8 (design section F, tasks 8.1-8.5, ADR-022 step 5):
 * obstacle-avoiding edge router behind the `EdgeRouter` strategy interface.
 *
 * Pure TypeScript, world coordinates, no canvas, no persistence: port slots
 * are recomputed from the edge set on every call. Ideas reimplemented from
 * archify (`tt-a1i/archify`, Apache-2.0/MIT); no files copied verbatim.
 *
 * Pipeline of {@link routeEdges}:
 * 1. Port spreading — edges that share a node side are ordered by the
 *    position of their other end and spread along the side with
 *    {@link READABLE_PORT_GAP}, so reciprocal edges get separate ports and
 *    lanes. Manual edges keep their side-centre ports.
 * 2. Routing — `straight` edges bypass the router (one segment between the
 *    ports), `manual` edges return their waypoints unchanged, and
 *    `orthogonal` edges run an A* grid search with obstacle clearance
 *    ({@link BYPASS_CLEARANCE}), an endpoint stub ({@link ENDPOINT_STUB}),
 *    a bend penalty ({@link BEND_PENALTY}) and a soft separation penalty
 *    from already routed segments ({@link ROUTE_SEPARATION}).
 * 3. Label placement — candidates along the owning route, rejected when
 *    they overlap nodes, frames, other labels or any route, with a
 *    deterministic fallback ring.
 *
 * Obstacle rectangles that contain an edge's endpoint node or port (the
 * edge's own container/group frame) are ignored for that edge.
 */
import type { HandleSide } from './handles.js';

/** Minimum distance between two ports that share a node side. */
export const READABLE_PORT_GAP = 22;
/** Margin kept between a spread port and the corners of its side. */
export const AUTOMATIC_PORT_CORNER_GUTTER = 16;
/** Clearance automatic routes keep from foreign node and frame rectangles. */
export const BYPASS_CLEARANCE = 16;
/** Corner radius of the optional rounded drawing helper (not hit testing). */
export const ROUNDED_CORNER_RADIUS = 8;
/** Length of the perpendicular stub every automatic route leaves/enters a port with. */
export const ENDPOINT_STUB = 24;
/** Extra cost charged for every change of direction inside the grid search. */
export const BEND_PENALTY = 40;
/** Distance below which an already routed segment penalises a candidate segment. */
export const ROUTE_SEPARATION = 12;
/** Maximum soft penalty charged by one too-close already routed segment. */
export const SEPARATION_PENALTY = 300;
/** Perpendicular distance between a route and its label. */
export const LABEL_GAP = 4;
/** Padding added around nodes and frames when testing label overlaps. */
export const LABEL_PAD = 4;
/** lw-chg-033 P2/C1: GROUPING frame header-band height. Shared with edge-label.ts
 *  so routed and interactive label placement agree: only the title band and
 *  border strokes block a label, the interior stays available. */
export const GROUPING_HEADER_BAND_H = 24;
/** Margin around the endpoint bounding box that bounds the search lattice. */
export const ROUTER_WINDOW_MARGIN = 256;
/** Expansion cap per search attempt; exceeding it falls through to the next attempt. */
export const ROUTER_EXPANSION_CAP = 20000;

export type RouterPoint = { x: number; y: number };
export type RouterRect = { x: number; y: number; w: number; h: number };

export type RouterNode = {
  id: string;
  rect: RouterRect;
};

export type RouterEdgeStyle = 'orthogonal' | 'straight';

export type RouterEdge = {
  id: string;
  /** Node id of the source end. */
  source: string;
  /** Node id of the target end. */
  target: string;
  sourceSide: HandleSide;
  targetSide: HandleSide;
  /** Path style; defaults to 'orthogonal'. Straight bypasses the grid search. */
  style?: RouterEdgeStyle;
  /** Manual routes (waypoints) are never rerouted; defaults to false. */
  manual?: boolean;
  /** Interior waypoints, used verbatim when `manual` is true. */
  waypoints?: readonly RouterPoint[];
  /** Label text; empty or missing means no label rectangle. */
  label?: string;
  /** Measured label size in world units; estimated from the text when omitted. */
  labelSize?: { w: number; h: number };
};

export type RouterInput = {
  nodes: readonly RouterNode[];
  /** Container and group frames the routes must keep clear of. */
  obstacles?: readonly RouterRect[];
  edges: readonly RouterEdge[];
};

export type RoutedEdge = {
  id: string;
  /** World polyline; the first point is the source port, the last the target port. */
  points: RouterPoint[];
  sourcePort: RouterPoint;
  targetPort: RouterPoint;
  labelRect: RouterRect | null;
  manual: boolean;
  style: RouterEdgeStyle;
};

/** ADR-022 step 5 strategy interface; implementations are pure functions of the input. */
export interface EdgeRouter {
  readonly id: string;
  route(input: RouterInput): RoutedEdge[];
}

export type RouterOptions = {
  portGap?: number;
  cornerGutter?: number;
  bypassClearance?: number;
  endpointStub?: number;
  bendPenalty?: number;
  routeSeparation?: number;
  separationPenalty?: number;
  labelGap?: number;
  labelPad?: number;
  windowMargin?: number;
  expansionCap?: number;
};

type Config = Required<RouterOptions>;

const EPS = 1e-9;

const DEFAULT_CONFIG: Config = {
  portGap: READABLE_PORT_GAP,
  cornerGutter: AUTOMATIC_PORT_CORNER_GUTTER,
  bypassClearance: BYPASS_CLEARANCE,
  endpointStub: ENDPOINT_STUB,
  bendPenalty: BEND_PENALTY,
  routeSeparation: ROUTE_SEPARATION,
  separationPenalty: SEPARATION_PENALTY,
  labelGap: LABEL_GAP,
  labelPad: LABEL_PAD,
  windowMargin: ROUTER_WINDOW_MARGIN,
  expansionCap: ROUTER_EXPANSION_CAP,
};

const SIDE_NORMAL: Record<HandleSide, { dx: number; dy: number }> = {
  n: { dx: 0, dy: -1 },
  e: { dx: 1, dy: 0 },
  s: { dx: 0, dy: 1 },
  w: { dx: -1, dy: 0 },
};

/** Search directions: 0 = +x, 1 = +y, 2 = -x, 3 = -y; the opposite of d is (d + 2) % 4. */
const DIR_VECTORS = [
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: -1 },
] as const;

type Seg = { ax: number; ay: number; bx: number; by: number };

/** Uniform-grid spatial index over item bounding boxes. */
class SpatialIndex<T> {
  readonly items: T[] = [];
  private readonly buckets = new Map<number, number[]>();
  private stamps = new Int32Array(1024);
  private stampId = 0;
  private readonly cell: number;

  constructor(cell = 64) {
    this.cell = cell;
  }

  insert(value: T, bbox: RouterRect): void {
    const index = this.items.length;
    this.items.push(value);
    if (index >= this.stamps.length) {
      const grown = new Int32Array(this.stamps.length * 2);
      grown.set(this.stamps);
      this.stamps = grown;
    }
    const c = this.cell;
    const x0 = Math.floor(bbox.x / c);
    const x1 = Math.floor((bbox.x + bbox.w) / c);
    const y0 = Math.floor(bbox.y / c);
    const y1 = Math.floor((bbox.y + bbox.h) / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = (cx + 32768) * 65536 + (cy + 32768);
        const bucket = this.buckets.get(key);
        if (bucket) bucket.push(index);
        else this.buckets.set(key, [index]);
      }
    }
  }

  /** Indices of items whose bounding box shares a grid cell with `bbox` (superset query). */
  query(bbox: RouterRect): number[] {
    this.stampId += 1;
    const out: number[] = [];
    const c = this.cell;
    const x0 = Math.floor(bbox.x / c);
    const x1 = Math.floor((bbox.x + bbox.w) / c);
    const y0 = Math.floor(bbox.y / c);
    const y1 = Math.floor((bbox.y + bbox.h) / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.buckets.get((cx + 32768) * 65536 + (cy + 32768));
        if (!bucket) continue;
        for (const index of bucket) {
          if (this.stamps[index] === this.stampId) continue;
          this.stamps[index] = this.stampId;
          out.push(index);
        }
      }
    }
    return out;
  }
}

function rectOfPoint(p: RouterPoint): RouterRect {
  return { x: p.x, y: p.y, w: 0, h: 0 };
}

function padRect(r: RouterRect, pad: number): RouterRect {
  return { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
}

function rectsOverlapStrict(a: RouterRect, b: RouterRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function rectsOverlapOrTouch(a: RouterRect, b: RouterRect): boolean {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}

function rectContainsRect(outer: RouterRect, inner: RouterRect): boolean {
  return (
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    outer.x + outer.w >= inner.x + inner.w &&
    outer.y + outer.h >= inner.y + inner.h
  );
}

function pointInRectStrict(px: number, py: number, r: RouterRect): boolean {
  return px > r.x && px < r.x + r.w && py > r.y && py < r.y + r.h;
}

function rectCenter(rect: RouterRect): RouterPoint {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function boundingBox(rects: readonly RouterRect[]): RouterRect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Open t-interval inside [0,1] where lo < p + t*d < hi, or null when empty. */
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

function pointSegmentDistance(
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

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segmentsCrossProperly(a: Seg, b: Seg): boolean {
  const d1 = orient(b.ax, b.ay, b.bx, b.by, a.ax, a.ay);
  const d2 = orient(b.ax, b.ay, b.bx, b.by, a.bx, a.by);
  const d3 = orient(a.ax, a.ay, a.bx, a.by, b.ax, b.ay);
  const d4 = orient(a.ax, a.ay, a.bx, a.by, b.bx, b.by);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentSegmentDistance(a: Seg, b: Seg): number {
  if (segmentsCrossProperly(a, b)) return 0;
  return Math.min(
    pointSegmentDistance(a.ax, a.ay, b.ax, b.ay, b.bx, b.by),
    pointSegmentDistance(a.bx, a.by, b.ax, b.ay, b.bx, b.by),
    pointSegmentDistance(b.ax, b.ay, a.ax, a.ay, a.bx, a.by),
    pointSegmentDistance(b.bx, b.by, a.ax, a.ay, a.bx, a.by),
  );
}

function dirIndexOf(dx: number, dy: number): number {
  for (let i = 0; i < DIR_VECTORS.length; i++) {
    if (DIR_VECTORS[i]!.dx === dx && DIR_VECTORS[i]!.dy === dy) return i;
  }
  return 0;
}

function stepIndex(
  ix: number,
  iy: number,
  dir: number,
  nx: number,
  ny: number,
): { ix: number; iy: number } | null {
  switch (dir) {
    case 0:
      return ix + 1 < nx ? { ix: ix + 1, iy } : null;
    case 1:
      return iy + 1 < ny ? { ix, iy: iy + 1 } : null;
    case 2:
      return ix > 0 ? { ix: ix - 1, iy } : null;
    default:
      return iy > 0 ? { ix, iy: iy - 1 } : null;
  }
}

function heapPush(f: number[], s: number[], fv: number, sv: number): void {
  f.push(fv);
  s.push(sv);
  let i = s.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (f[p]! <= f[i]!) break;
    const tf = f[p]!;
    f[p] = f[i]!;
    f[i] = tf;
    const ts = s[p]!;
    s[p] = s[i]!;
    s[i] = ts;
    i = p;
  }
}

function heapPop(f: number[], s: number[]): number {
  const top = s[0]!;
  const lastF = f.pop()!;
  const lastS = s.pop()!;
  if (s.length > 0) {
    f[0] = lastF;
    s[0] = lastS;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      let m = i;
      if (l < s.length && f[l]! < f[m]!) m = l;
      if (r < s.length && f[r]! < f[m]!) m = r;
      if (m === i) break;
      const tf = f[m]!;
      f[m] = f[i]!;
      f[i] = tf;
      const ts = s[m]!;
      s[m] = s[i]!;
      s[i] = ts;
      i = m;
    }
  }
  return top;
}

function sideAxis(side: HandleSide): 'x' | 'y' {
  return side === 'n' || side === 's' ? 'x' : 'y';
}

function sideExtent(rect: RouterRect, side: HandleSide): { lo: number; hi: number } {
  return side === 'n' || side === 's'
    ? { lo: rect.x, hi: rect.x + rect.w }
    : { lo: rect.y, hi: rect.y + rect.h };
}

function sidePointAt(rect: RouterRect, side: HandleSide, axisPos: number): RouterPoint {
  switch (side) {
    case 'n':
      return { x: axisPos, y: rect.y };
    case 's':
      return { x: axisPos, y: rect.y + rect.h };
    case 'w':
      return { x: rect.x, y: axisPos };
    case 'e':
      return { x: rect.x + rect.w, y: axisPos };
  }
}

function sideCenter(rect: RouterRect, side: HandleSide): RouterPoint {
  const { lo, hi } = sideExtent(rect, side);
  return sidePointAt(rect, side, (lo + hi) / 2);
}

/**
 * Port positions along one side: ideals (sorted ascending) clamped into
 * [lo, hi] and pushed apart to the minimum gap. When the side cannot fit the
 * gap, the ports are distributed evenly (documented last resort).
 */
function spreadPositions(ideals: readonly number[], lo: number, hi: number, gap: number): number[] {
  const k = ideals.length;
  if (k === 0) return [];
  const mid = (lo + hi) / 2;
  if (k === 1 || hi - lo < EPS) return ideals.map(() => mid);
  const pos = ideals.map((v) => Math.min(Math.max(v, lo), hi));
  for (let i = 1; i < k; i++) pos[i] = Math.max(pos[i]!, pos[i - 1]! + gap);
  if (pos[k - 1]! > hi) {
    pos[k - 1] = hi;
    for (let i = k - 2; i >= 0; i--) pos[i] = Math.min(pos[i]!, pos[i + 1]! - gap);
    for (let i = 1; i < k; i++) pos[i] = Math.max(pos[i]!, pos[i - 1]! + gap);
  }
  if (pos[0]! < lo) {
    const shift = lo - pos[0]!;
    for (let i = 0; i < k; i++) pos[i] = pos[i]! + shift;
  }
  if (pos[k - 1]! > hi + EPS) {
    return ideals.map((_, i) => lo + ((hi - lo) * i) / (k - 1));
  }
  return pos;
}

type EdgeEnd = {
  edgeIndex: number;
  end: 'source' | 'target';
  nodeId: string;
  side: HandleSide;
  otherX: number;
  otherY: number;
};

/**
 * Render-time port slots. Edges sharing a node side are ordered by the
 * position of their other end (ties broken by edge id, then end kind) and
 * spread along the side; a single edge keeps the side centre. Manual edges
 * are excluded so their routes stay unchanged.
 */
function computePorts(
  input: RouterInput,
  nodes: ReadonlyMap<string, RouterRect>,
  cfg: Config,
): { sourcePort: RouterPoint; targetPort: RouterPoint }[] {
  const ports = input.edges.map((edge) => ({
    sourcePort: sideCenter(nodes.get(edge.source)!, edge.sourceSide),
    targetPort: sideCenter(nodes.get(edge.target)!, edge.targetSide),
  }));
  const groups = new Map<string, EdgeEnd[]>();
  input.edges.forEach((edge, edgeIndex) => {
    if (edge.manual === true) return;
    const sc = rectCenter(nodes.get(edge.source)!);
    const tc = rectCenter(nodes.get(edge.target)!);
    const ends: EdgeEnd[] = [
      { edgeIndex, end: 'source', nodeId: edge.source, side: edge.sourceSide, otherX: tc.x, otherY: tc.y },
      { edgeIndex, end: 'target', nodeId: edge.target, side: edge.targetSide, otherX: sc.x, otherY: sc.y },
    ];
    for (const end of ends) {
      const key = `${end.nodeId}|${end.side}`;
      const group = groups.get(key);
      if (group) group.push(end);
      else groups.set(key, [end]);
    }
  });
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const first = group[0]!;
    const rect = nodes.get(first.nodeId)!;
    const { lo, hi } = sideExtent(rect, first.side);
    const gutter = Math.min(cfg.cornerGutter, (hi - lo) / 2);
    const axis = sideAxis(first.side);
    const ideal = (end: EdgeEnd): number => (axis === 'x' ? end.otherX : end.otherY);
    const sorted = [...group].sort((a, b) => {
      const d = ideal(a) - ideal(b);
      if (d !== 0) return d;
      const ea = input.edges[a.edgeIndex]!.id;
      const eb = input.edges[b.edgeIndex]!.id;
      if (ea !== eb) return ea < eb ? -1 : 1;
      if (a.end !== b.end) return a.end === 'source' ? -1 : 1;
      return 0;
    });
    const positions = spreadPositions(sorted.map(ideal), lo + gutter, hi - gutter, cfg.portGap);
    sorted.forEach((end, i) => {
      const point = sidePointAt(rect, first.side, positions[i]!);
      if (end.end === 'source') ports[end.edgeIndex]!.sourcePort = point;
      else ports[end.edgeIndex]!.targetPort = point;
    });
  }
  return ports;
}

function collapseColinear(points: readonly RouterPoint[]): RouterPoint[] {
  const deduped: RouterPoint[] = [];
  for (const p of points) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.x - p.x) < EPS && Math.abs(prev.y - p.y) < EPS) continue;
    deduped.push({ x: p.x, y: p.y });
  }
  const out: RouterPoint[] = [];
  for (const p of deduped) {
    out.push(p);
    while (out.length >= 3) {
      const a = out[out.length - 3]!;
      const b = out[out.length - 2]!;
      const c = out[out.length - 1]!;
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
      if (Math.abs(cross) < EPS && dot >= 0) out.splice(out.length - 2, 1);
      else break;
    }
  }
  return out;
}

type Lattice = { xs: number[]; ys: number[] };

function buildLattice(
  window: RouterRect,
  hardRects: readonly RouterRect[],
  points: readonly RouterPoint[],
): Lattice {
  const xs = new Set<number>();
  const ys = new Set<number>();
  xs.add(window.x);
  xs.add(window.x + window.w);
  ys.add(window.y);
  ys.add(window.y + window.h);
  for (const r of hardRects) {
    if (!rectsOverlapOrTouch(r, window)) continue;
    xs.add(r.x);
    xs.add(r.x + r.w);
    ys.add(r.y);
    ys.add(r.y + r.h);
  }
  for (const p of points) {
    xs.add(p.x);
    ys.add(p.y);
  }
  return { xs: [...xs].sort((a, b) => a - b), ys: [...ys].sort((a, b) => a - b) };
}

/**
 * A* over the lattice of obstacle edges, ports and stubs. The first move
 * leaves the source port along its side normal and the goal is entered along
 * the target side normal (the endpoint stub); both constraints are relaxed in
 * the second attempt. Already routed segments add a soft separation penalty.
 * Returns the full polyline from source port to target port, or null.
 */
function searchGridRoute(
  srcPort: RouterPoint,
  srcSide: HandleSide,
  tgtPort: RouterPoint,
  tgtSide: HandleSide,
  lattice: Lattice,
  hard: SpatialIndex<RouterRect>,
  soft: SpatialIndex<Seg>,
  cfg: Config,
  relaxPorts: boolean,
): RouterPoint[] | null {
  const { xs, ys } = lattice;
  const nx = xs.length;
  const ny = ys.length;
  if (nx < 2 || ny < 2) return null;
  if (Math.abs(srcPort.x - tgtPort.x) < EPS && Math.abs(srcPort.y - tgtPort.y) < EPS) {
    return [{ ...srcPort }, { ...tgtPort }];
  }
  const xIndex = new Map<number, number>();
  xs.forEach((x, i) => xIndex.set(x, i));
  const yIndex = new Map<number, number>();
  ys.forEach((y, i) => yIndex.set(y, i));
  const srcIx = xIndex.get(srcPort.x);
  const srcIy = yIndex.get(srcPort.y);
  const tgtIx = xIndex.get(tgtPort.x);
  const tgtIy = yIndex.get(tgtPort.y);
  if (srcIx === undefined || srcIy === undefined || tgtIx === undefined || tgtIy === undefined) {
    return null;
  }

  const stateCount = nx * ny * 4;
  const gScore = new Float64Array(stateCount).fill(Infinity);
  const parent = new Int32Array(stateCount).fill(-1);
  const closed = new Uint8Array(stateCount);
  const heapF: number[] = [];
  const heapS: number[] = [];

  const stateOf = (ix: number, iy: number, dir: number): number => (iy * nx + ix) * 4 + dir;
  const tgtNormal = SIDE_NORMAL[tgtSide];
  const goalDir = (dirIndexOf(tgtNormal.dx, tgtNormal.dy) + 2) % 4;
  const heuristic = (ix: number, iy: number): number =>
    Math.abs(xs[ix]! - tgtPort.x) + Math.abs(ys[iy]! - tgtPort.y);

  const segmentBlocked = (ax: number, ay: number, bx: number, by: number): boolean => {
    const bbox = {
      x: Math.min(ax, bx),
      y: Math.min(ay, by),
      w: Math.abs(bx - ax),
      h: Math.abs(by - ay),
    };
    for (const i of hard.query(bbox)) {
      if (segmentIntersectsRectStrict(ax, ay, bx, by, hard.items[i]!)) return true;
    }
    return false;
  };

  const separationCost = (ax: number, ay: number, bx: number, by: number): number => {
    const pad = cfg.routeSeparation;
    const bbox = {
      x: Math.min(ax, bx) - pad,
      y: Math.min(ay, by) - pad,
      w: Math.abs(bx - ax) + 2 * pad,
      h: Math.abs(by - ay) + 2 * pad,
    };
    let cost = 0;
    const seg: Seg = { ax, ay, bx, by };
    for (const i of soft.query(bbox)) {
      const d = segmentSegmentDistance(seg, soft.items[i]!);
      if (d < pad) cost += cfg.separationPenalty * (1 - d / pad);
    }
    return cost;
  };

  const srcNormal = SIDE_NORMAL[srcSide];
  const seedDir = dirIndexOf(srcNormal.dx, srcNormal.dy);
  const seedDirs = relaxPorts ? [0, 1, 2, 3] : [seedDir];
  for (const dir of seedDirs) {
    const step = stepIndex(srcIx, srcIy, dir, nx, ny);
    if (!step) continue;
    const ax = xs[srcIx]!;
    const ay = ys[srcIy]!;
    const bx = xs[step.ix]!;
    const by = ys[step.iy]!;
    if (segmentBlocked(ax, ay, bx, by)) continue;
    const state = stateOf(step.ix, step.iy, dir);
    const g = Math.hypot(bx - ax, by - ay);
    if (g < gScore[state]!) {
      gScore[state] = g;
      parent[state] = -1;
      heapPush(heapF, heapS, g + heuristic(step.ix, step.iy), state);
    }
  }

  let expansions = 0;
  while (heapS.length > 0) {
    const state = heapPop(heapF, heapS);
    if (closed[state]) continue;
    closed[state] = 1;
    const dir = state % 4;
    const cell = (state - dir) / 4;
    const ix = cell % nx;
    const iy = (cell - ix) / nx;
    if (ix === tgtIx && iy === tgtIy && (relaxPorts || dir === goalDir)) {
      const points: RouterPoint[] = [];
      let cursor = state;
      for (;;) {
        const d = cursor % 4;
        const c = (cursor - d) / 4;
        const px = c % nx;
        const py = (c - px) / nx;
        points.push({ x: xs[px]!, y: ys[py]! });
        const p = parent[cursor]!;
        if (p < 0) break;
        cursor = p;
      }
      points.reverse();
      points.unshift({ x: srcPort.x, y: srcPort.y });
      return points;
    }
    expansions += 1;
    if (expansions > cfg.expansionCap) return null;
    for (let d = 0; d < 4; d++) {
      const step = stepIndex(ix, iy, d, nx, ny);
      if (!step) continue;
      const ax = xs[ix]!;
      const ay = ys[iy]!;
      const bx = xs[step.ix]!;
      const by = ys[step.iy]!;
      if (segmentBlocked(ax, ay, bx, by)) continue;
      const next = stateOf(step.ix, step.iy, d);
      if (closed[next]) continue;
      let cost = Math.hypot(bx - ax, by - ay);
      if (d !== dir) cost += cfg.bendPenalty;
      cost += separationCost(ax, ay, bx, by);
      const ng = gScore[state]! + cost;
      if (ng < gScore[next]!) {
        gScore[next] = ng;
        parent[next] = state;
        heapPush(heapF, heapS, ng + heuristic(step.ix, step.iy), next);
      }
    }
  }
  return null;
}

/** Last-resort route when the grid search finds nothing: the clearest of four elbows. */
function naiveElbow(
  srcPort: RouterPoint,
  tgtPort: RouterPoint,
  hardRects: readonly RouterRect[],
): RouterPoint[] {
  const sx = srcPort.x;
  const sy = srcPort.y;
  const tx = tgtPort.x;
  const ty = tgtPort.y;
  const candidates: RouterPoint[][] = [];
  if (Math.abs(tx - sx) > EPS && Math.abs(ty - sy) > EPS) {
    const midX = (sx + tx) / 2;
    const midY = (sy + ty) / 2;
    candidates.push([srcPort, { x: midX, y: sy }, { x: midX, y: ty }, tgtPort]);
    candidates.push([srcPort, { x: sx, y: midY }, { x: tx, y: midY }, tgtPort]);
    candidates.push([srcPort, { x: tx, y: sy }, tgtPort]);
    candidates.push([srcPort, { x: sx, y: ty }, tgtPort]);
  } else {
    candidates.push([srcPort, tgtPort]);
  }
  let best: RouterPoint[] = candidates[0]!;
  let bestScore = Infinity;
  for (const candidate of candidates) {
    const points = collapseColinear(candidate);
    let score = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]!;
      const b = points[i + 1]!;
      score += Math.hypot(b.x - a.x, b.y - a.y) * 1e-3;
      for (const r of hardRects) {
        if (segmentIntersectsRectStrict(a.x, a.y, b.x, b.y, r)) score += 1;
      }
    }
    if (score < bestScore) {
      bestScore = score;
      best = points;
    }
  }
  return best;
}

function routeOrthogonal(
  edge: RouterEdge,
  srcRect: RouterRect,
  tgtRect: RouterRect,
  srcPort: RouterPoint,
  tgtPort: RouterPoint,
  nodes: ReadonlyMap<string, RouterRect>,
  frames: readonly RouterRect[],
  soft: SpatialIndex<Seg>,
  cfg: Config,
): RouterPoint[] {
  const hardRects: RouterRect[] = [];
  for (const [id, rect] of nodes) {
    const endpoint = id === edge.source || id === edge.target;
    hardRects.push(padRect(rect, endpoint ? 0 : cfg.bypassClearance));
  }
  for (const frame of frames) {
    // A frame that contains an endpoint (the edge's own container/group) is no obstacle for it.
    if (
      rectContainsRect(frame, srcRect) ||
      rectContainsRect(frame, tgtRect) ||
      pointInRectStrict(srcPort.x, srcPort.y, frame) ||
      pointInRectStrict(tgtPort.x, tgtPort.y, frame)
    ) {
      continue;
    }
    hardRects.push(padRect(frame, cfg.bypassClearance));
  }

  const srcNormal = SIDE_NORMAL[edge.sourceSide];
  const tgtNormal = SIDE_NORMAL[edge.targetSide];
  const srcStub = {
    x: srcPort.x + srcNormal.dx * cfg.endpointStub,
    y: srcPort.y + srcNormal.dy * cfg.endpointStub,
  };
  const tgtStub = {
    x: tgtPort.x + tgtNormal.dx * cfg.endpointStub,
    y: tgtPort.y + tgtNormal.dy * cfg.endpointStub,
  };
  const window = padRect(
    boundingBox([
      srcRect,
      tgtRect,
      rectOfPoint(srcPort),
      rectOfPoint(tgtPort),
      rectOfPoint(srcStub),
      rectOfPoint(tgtStub),
    ]),
    cfg.windowMargin,
  );

  const hard = new SpatialIndex<RouterRect>();
  for (const r of hardRects) hard.insert(r, r);
  const lattice = buildLattice(window, hardRects, [srcPort, tgtPort, srcStub, tgtStub]);

  let points = searchGridRoute(srcPort, edge.sourceSide, tgtPort, edge.targetSide, lattice, hard, soft, cfg, false);
  if (!points) {
    points = searchGridRoute(srcPort, edge.sourceSide, tgtPort, edge.targetSide, lattice, hard, soft, cfg, true);
  }
  if (!points) {
    points = naiveElbow(srcPort, tgtPort, hardRects);
  }
  return collapseColinear(points);
}

function estimateLabelSize(text: string): { w: number; h: number } {
  return { w: Math.min(240, Math.max(24, text.length * 7 + 10)), h: 16 };
}

function polylineLength(points: readonly RouterPoint[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.hypot(points[i + 1]!.x - points[i]!.x, points[i + 1]!.y - points[i]!.y);
  }
  return total;
}

function pointAtLength(points: readonly RouterPoint[], target: number): RouterPoint {
  let walked = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > EPS && walked + len >= target) {
      const t = (target - walked) / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    walked += len;
  }
  return { ...points[points.length - 1]! };
}

/**
 * Collision-free label placement: candidates beside the owning route are
 * rejected when they overlap nodes, frames, any route or an already placed
 * label; a deterministic fallback ring around the route midpoint follows.
 */
function placeLabel(
  points: readonly RouterPoint[],
  w: number,
  h: number,
  nodes: ReadonlyMap<string, RouterRect>,
  frames: readonly RouterRect[],
  routed: readonly RoutedEdge[],
  placed: readonly RouterRect[],
  cfg: Config,
): RouterRect {
  const blocked = (r: RouterRect): boolean => {
    for (const rect of nodes.values()) {
      if (rectsOverlapStrict(r, padRect(rect, cfg.labelPad))) return true;
    }
    // lw-chg-033 P2/C1: frames (GROUPING containers) only block labels in their
    // header band (top GROUPING_HEADER_BAND_H px) plus border strokes, matching
    // the interactive edge-label.ts placement. The interior stays available for
    // labels of edges that live inside the container.
    for (const frame of frames) {
      const headerBand = { x: frame.x, y: frame.y, w: frame.w, h: Math.min(frame.h, GROUPING_HEADER_BAND_H) };
      if (rectsOverlapStrict(r, padRect(headerBand, cfg.labelPad))) return true;
    }
    for (const other of routed) {
      const pts = other.points;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k]!;
        const b = pts[k + 1]!;
        if (segmentIntersectsRectStrict(a.x, a.y, b.x, b.y, r)) return true;
      }
    }
    for (const label of placed) {
      if (rectsOverlapStrict(r, label)) return true;
    }
    return false;
  };

  const tryCenter = (cx: number, cy: number): RouterRect | null => {
    const r = { x: cx - w / 2, y: cy - h / 2, w, h };
    return blocked(r) ? null : r;
  };

  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k]!;
    const b = points[k + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < EPS) continue;
    const ux = dx / len;
    const uy = dy / len;
    // Perpendicular half-extent of the label box for this segment direction.
    const support = (w * Math.abs(uy) + h * Math.abs(ux)) / 2;
    const off = support + cfg.labelGap;
    const px = -uy;
    const py = ux;
    for (const t of [0.5, 0.25, 0.75]) {
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      for (const sign of [1, -1]) {
        const hit = tryCenter(cx + px * off * sign, cy + py * off * sign);
        if (hit) return hit;
      }
    }
  }

  const mid = pointAtLength(points, polylineLength(points) / 2);
  for (const radius of [48, 80, 112, 144, 176, 208]) {
    for (let k = 0; k < 8; k++) {
      const angle = -Math.PI / 2 + (k * Math.PI) / 4;
      const hit = tryCenter(mid.x + Math.cos(angle) * radius, mid.y + Math.sin(angle) * radius);
      if (hit) return hit;
    }
  }
  // Last resort: the first ring position, placed even when blocked (deterministic).
  return { x: mid.x - w / 2, y: mid.y - 48 - h / 2, w, h };
}

function placeLabels(
  input: RouterInput,
  routed: RoutedEdge[],
  nodes: ReadonlyMap<string, RouterRect>,
  frames: readonly RouterRect[],
  cfg: Config,
): void {
  const placed: RouterRect[] = [];
  input.edges.forEach((edge, i) => {
    const text = edge.label ?? '';
    if (text.length === 0) return;
    const size = edge.labelSize ?? estimateLabelSize(text);
    if (size.w <= 0 || size.h <= 0) return;
    const route = routed[i]!;
    const rect = placeLabel(route.points, size.w, size.h, nodes, frames, routed, placed, cfg);
    route.labelRect = rect;
    placed.push(rect);
  });
}

/**
 * The section F router as a pure function: node rectangles, container/group
 * frames as obstacles, and edges with side ids and a manual flag in; per edge
 * the world polyline, the final port points and the label rectangle out.
 * Routes are computed in input order; each finished route separates the ones
 * after it. Throws when an edge references an unknown node id.
 */
export function routeEdges(input: RouterInput, options: RouterOptions = {}): RoutedEdge[] {
  const cfg: Config = { ...DEFAULT_CONFIG, ...options };
  const nodes = new Map<string, RouterRect>();
  for (const n of input.nodes) nodes.set(n.id, n.rect);
  for (const edge of input.edges) {
    if (!nodes.has(edge.source)) {
      throw new Error(`edge-router: edge "${edge.id}" references unknown source node "${edge.source}"`);
    }
    if (!nodes.has(edge.target)) {
      throw new Error(`edge-router: edge "${edge.id}" references unknown target node "${edge.target}"`);
    }
  }
  const frames = input.obstacles ?? [];
  const ports = computePorts(input, nodes, cfg);
  const soft = new SpatialIndex<Seg>();
  const routed: RoutedEdge[] = [];

  input.edges.forEach((edge, i) => {
    const srcRect = nodes.get(edge.source)!;
    const tgtRect = nodes.get(edge.target)!;
    const style = edge.style ?? 'orthogonal';
    const manual = edge.manual === true;
    const sourcePort = ports[i]!.sourcePort;
    const targetPort = ports[i]!.targetPort;
    let points: RouterPoint[];
    if (manual) {
      // Manual routes are never rerouted: side-centre ports plus the stored waypoints verbatim.
      points = [
        { ...sourcePort },
        ...(edge.waypoints ?? []).map((p) => ({ x: p.x, y: p.y })),
        { ...targetPort },
      ];
    } else if (style === 'straight') {
      // Straight style bypasses the router.
      points = [{ ...sourcePort }, { ...targetPort }];
    } else {
      points = routeOrthogonal(edge, srcRect, tgtRect, sourcePort, targetPort, nodes, frames, soft, cfg);
    }
    for (let k = 0; k < points.length - 1; k++) {
      const a = points[k]!;
      const b = points[k + 1]!;
      if (Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS) continue;
      soft.insert(
        { ax: a.x, ay: a.y, bx: b.x, by: b.y },
        {
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          w: Math.abs(b.x - a.x),
          h: Math.abs(b.y - a.y),
        },
      );
    }
    routed.push({
      id: edge.id,
      points,
      sourcePort: points[0]!,
      targetPort: points[points.length - 1]!,
      labelRect: null,
      manual,
      style,
    });
  });

  placeLabels(input, routed, nodes, frames, cfg);
  return routed;
}

/** Registry id of the section-F grid router (the renderer default, AC-52). */
export const GRID_ROUTER_ID = 'grid';

/** Creates the section F grid router as an {@link EdgeRouter} strategy. */
export function createEdgeRouter(options: RouterOptions = {}): EdgeRouter {
  return {
    id: GRID_ROUTER_ID,
    route: (input: RouterInput) => routeEdges(input, options),
  };
}

export type RoundedCornerCommand =
  | { kind: 'move'; to: RouterPoint }
  | { kind: 'line'; to: RouterPoint }
  | { kind: 'quadratic'; control: RouterPoint; to: RouterPoint };

/**
 * Rounded corners (radius {@link ROUNDED_CORNER_RADIUS}) as a pure drawing
 * helper on a polyline: each interior vertex is cut back along both segments
 * and joined with a quadratic curve through the vertex. Drawing detail only —
 * hit testing keeps using the raw polyline points.
 */
export function roundedCornerPath(
  points: readonly RouterPoint[],
  radius: number = ROUNDED_CORNER_RADIUS,
): RoundedCornerCommand[] {
  if (points.length === 0) return [];
  const commands: RoundedCornerCommand[] = [{ kind: 'move', to: { ...points[0]! } }];
  if (points.length === 1) return commands;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    const next = points[i + 1]!;
    const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
    const cross = (cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (inLen < EPS || outLen < EPS || Math.abs(cross) < EPS || r < EPS) {
      commands.push({ kind: 'line', to: { x: cur.x, y: cur.y } });
      continue;
    }
    const entry = {
      x: cur.x + ((prev.x - cur.x) / inLen) * r,
      y: cur.y + ((prev.y - cur.y) / inLen) * r,
    };
    const exit = {
      x: cur.x + ((next.x - cur.x) / outLen) * r,
      y: cur.y + ((next.y - cur.y) / outLen) * r,
    };
    commands.push({ kind: 'line', to: entry });
    commands.push({ kind: 'quadratic', control: { x: cur.x, y: cur.y }, to: exit });
  }
  commands.push({ kind: 'line', to: { ...points[points.length - 1]! } });
  return commands;
}
