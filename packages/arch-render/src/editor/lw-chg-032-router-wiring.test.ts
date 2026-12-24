// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P8.1 + P8.6 (design section F, tasks 8.1/8.6, ADR-022 step 5):
 * wiring of the profile-selected EdgeRouter into canvas drawing, hit testing
 * and PNG/SVG export, with the per-edge signature memo.
 *
 * - AC-16 (RTE-5): re-resolving a spec where only node X moved recomputes
 *   only the edges touching X; every other edge reuses its memoized route
 *   byte-identically, and an unchanged spec recomputes nothing.
 * - AC-17 (RTE-6): the canvas draw path and the PNG export path yield
 *   identical edge polylines for the same spec + presentation.
 * - AC-52 (PRF-6): a router registered under a test id and selected through
 *   the profile is the implementation drawing, hit testing and export all
 *   use; the default profile uses 'grid'.
 * - AC-18 (RTE-7) at wiring level: manual edges are never rerouted; straight
 *   edges stay one segment; self-loops keep the legacy path.
 */
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import {
  loadArchProject,
  parseArchProjectValue,
  resolveProfile,
  type ArchProject,
  type PresentationProfile,
  type RenderEdge,
  type RenderView,
} from '@linked-workspace/arch-core';
import { drawEdge } from './edges.js';
import { computeEdgePath } from './edge-geometry.js';
import { edgeLabelRect } from './edge-label.js';
import { routeEdges, type EdgeRouter, type RoutedEdge, type RouterInput } from './edge-router.js';
import {
  DEFAULT_EDGE_ROUTER_ID,
  registerEdgeRouter,
  resolveEdgeRouter,
  unregisterEdgeRouter,
} from './edge-routing.js';
import { computeDiagramExportLayout } from './export.js';
import { hitTestEdgeAtWorld } from './hit-test.js';
import { renderArchJsonToPngBuffer } from '../headless/render.js';
import { resolveRenderModel } from './render-view.js';
import { resolvePresentation } from './theme.js';
import { worldToScreen, type Viewport } from './viewport.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

// Use the same fonts as CLI export so the image is independent of host fonts.
const fontsDir = fileURLToPath(new URL('../../../../apps/workspace/public/fonts/', import.meta.url));
const vp: Viewport = { offsetX: 0, offsetY: 0, scale: 1 };

const REGISTERED: string[] = [];
afterAll(() => {
  for (const id of REGISTERED) unregisterEdgeRouter(id);
});

/** Register a spy router that delegates to the real grid router and records every call. */
function registerCountingRouter(id: string): { router: EdgeRouter; calls: RouterInput[]; outputs: RoutedEdge[][] } {
  const calls: RouterInput[] = [];
  const outputs: RoutedEdge[][] = [];
  const router: EdgeRouter = {
    id,
    route: (input: RouterInput): RoutedEdge[] => {
      calls.push(input);
      const out = routeEdges(input);
      outputs.push(out);
      return out;
    },
  };
  registerEdgeRouter(router);
  REGISTERED.push(id);
  return { router, calls, outputs };
}

function profileWithRouter(id: string, routerId: string): PresentationProfile {
  return { id, name: id, edges: { router: routerId } };
}

/** Project with four nodes and three edges; `ax`/`ay` position node A. */
function fourNodeProject(ax: number, ay: number, routerId: string, edgePrefix: string): ArchProject {
  return parseArchProjectValue({
    name: 'router-wiring',
    elements: [
      { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
      { id: 'b', type: 'APPLICATION_COMPONENT', name: 'B' },
      { id: 'c', type: 'APPLICATION_COMPONENT', name: 'C' },
      { id: 'd', type: 'APPLICATION_COMPONENT', name: 'D' },
    ],
    relations: [
      { id: `${edgePrefix}-e1`, type: 'SERVING', source: 'a', target: 'b', label: 'ab' },
      { id: `${edgePrefix}-e2`, type: 'SERVING', source: 'a', target: 'c', label: 'ac' },
      { id: `${edgePrefix}-e3`, type: 'SERVING', source: 'c', target: 'd', label: 'cd' },
    ],
    presentationProfiles: [profileWithRouter(`${edgePrefix}-profile`, routerId)],
    views: [
      {
        id: 'default',
        name: 'Default',
        profileId: `${edgePrefix}-profile`,
        viewNodes: [
          { elementId: 'a', x: ax, y: ay },
          { elementId: 'b', x: 400, y: 0 },
          { elementId: 'c', x: 0, y: 300 },
          { elementId: 'd', x: 400, y: 300 },
        ],
        viewEdges: [
          { relationId: `${edgePrefix}-e1` },
          { relationId: `${edgePrefix}-e2` },
          { relationId: `${edgePrefix}-e3` },
        ],
      },
    ],
  });
}

function edgeOf(spec: RenderView, id: string): RenderEdge {
  const edge = spec.edges.find((e) => e.id === id);
  if (!edge) throw new Error(`edge ${id} not found`);
  return edge;
}

/** Records every stroked polyline a context draws (moveTo/lineTo until stroke). */
type RecordedPath = { x: number; y: number }[];

function recordingContext(ctx: CanvasRenderingContext2D, paths: RecordedPath[]): CanvasRenderingContext2D {
  let current: RecordedPath | null = null;
  const handler: ProxyHandler<CanvasRenderingContext2D> = {
    get(target, prop) {
      if (prop === 'beginPath') {
        return () => {
          current = [];
          target.beginPath();
        };
      }
      if (prop === 'moveTo') {
        return (x: number, y: number) => {
          current?.push({ x, y });
          target.moveTo(x, y);
        };
      }
      if (prop === 'lineTo') {
        return (x: number, y: number) => {
          current?.push({ x, y });
          target.lineTo(x, y);
        };
      }
      if (prop === 'stroke') {
        return () => {
          if (current && current.length > 0) paths.push(current);
          current = null;
          target.stroke();
        };
      }
      const value: unknown = Reflect.get(target, prop) as unknown;
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
    set(target, prop, value) {
      Reflect.set(target, prop, value);
      return true;
    },
  };
  return new Proxy(ctx, handler);
}

function napiContext(width = 2000, height = 2000): CanvasRenderingContext2D {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  return ctx as unknown as CanvasRenderingContext2D;
}

describe(`${CHANGE} P8.1 router wiring cache`, () => {
  it(`[${CHANGE}/AC-16] moving one node recomputes only its edges; unchanged specs recompute nothing`, () => {
    const routerId = 'test-ac16-counting-router';
    const { calls } = registerCountingRouter(routerId);

    const before = resolveRenderModel(fourNodeProject(0, 0, routerId, 'ac16'));
    // First resolve: every edge is dirty, one router call with all three edges.
    expect(calls.length).toBe(1);
    expect(calls[0]!.edges.map((e) => e.id).sort()).toEqual(['ac16-e1', 'ac16-e2', 'ac16-e3']);
    const e3Before = edgeOf(before, 'ac16-e3').routed;
    const e1Before = edgeOf(before, 'ac16-e1').routed;
    expect(e3Before).toBeDefined();
    expect(e1Before).toBeDefined();

    // Move node A only: edges e1/e2 touch A, e3 does not.
    const moved = resolveRenderModel(fourNodeProject(60, 70, routerId, 'ac16'));
    expect(calls.length).toBe(2);
    expect(calls[1]!.edges.map((e) => e.id).sort()).toEqual(['ac16-e1', 'ac16-e2']);

    // The dragged node's edges were re-routed...
    const e1After = edgeOf(moved, 'ac16-e1').routed;
    expect(e1After).toBeDefined();
    expect(JSON.stringify(e1After!.points)).not.toBe(JSON.stringify(e1Before!.points));
    // ...and the uninvolved edge reuses its memoized route byte-identically.
    const e3After = edgeOf(moved, 'ac16-e3').routed;
    expect(e3After).toBe(e3Before);
    expect(JSON.stringify(e3After!.points)).toBe(JSON.stringify(e3Before!.points));

    // Re-resolving the unchanged spec recomputes nothing (spec-revision cache).
    const again = resolveRenderModel(fourNodeProject(60, 70, routerId, 'ac16'));
    expect(calls.length).toBe(2);
    expect(edgeOf(again, 'ac16-e1').routed).toBe(e1After);
  });
});

describe(`${CHANGE} P8.6 export matches canvas`, () => {
  it(`[${CHANGE}/AC-17] canvas draw path and PNG export path yield identical edge polylines`, async () => {
    const routerId = 'test-ac17-counting-router';
    const { calls, outputs } = registerCountingRouter(routerId);
    const project = fourNodeProject(0, 0, routerId, 'ac17');
    const json = JSON.stringify(project);

    // Canvas path: resolve the spec and draw each edge through drawEdge.
    const spec = resolveRenderModel(project);
    expect(calls.length).toBe(1);
    const canvasRoutes = new Map(outputs[0]!.map((r) => [r.id, r]));
    const nodeById = new Map(spec.nodes.map((n) => [n.id, n]));
    const pres = resolvePresentation({ profile: resolveProfile(project.presentationProfiles, 'ac17-profile') });

    const canvas = napiContext();
    for (const edge of spec.edges) {
      const paths: RecordedPath[] = [];
      const ctx = recordingContext(canvas, paths);
      drawEdge(ctx, edge, nodeById, vp, false, pres);
      // The drawn polyline is exactly the routed world polyline (identity viewport).
      expect(paths.length).toBeGreaterThanOrEqual(1);
      expect(paths[0]).toEqual(edge.routed!.points);
      // And it matches what the router computed for this edge.
      expect(paths[0]).toEqual(canvasRoutes.get(edge.id)!.points);
      // computeEdgePath (hit testing's path source) agrees.
      const path = computeEdgePath(edge, nodeById.get(edge.source)!, nodeById.get(edge.target)!, vp);
      expect(path!.points).toEqual(edge.routed!.points);
      // Router label placement: edgeLabelRect takes the router rectangle center.
      if (edge.routed!.labelRect && edge.label) {
        const rect = edgeLabelRect(edge, path!, vp, (text, scale) => text.length * 6 * scale, spec.nodes);
        const center = worldToScreen(
          vp,
          edge.routed!.labelRect.x + edge.routed!.labelRect.w / 2,
          edge.routed!.labelRect.y + edge.routed!.labelRect.h / 2,
        );
        expect(rect.x + rect.w / 2).toBeCloseTo(center.x, 6);
        expect(rect.y + rect.h / 2).toBeCloseTo(center.y, 6);
      }
    }

    // Export path (headless PNG): same json, same profile -> same router.
    // The P8.1 memo shares the computation, so the export reuses the exact
    // routes; a fresh edge-id variant proves an independent computation
    // agrees byte-for-byte.
    const png = await renderArchJsonToPngBuffer(json, { fontsDir });
    expect(png.length).toBeGreaterThan(2000);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(calls.length).toBe(1); // memo hit: the export shared the canvas computation

    const variant = fourNodeProject(0, 0, routerId, 'ac17b');
    const png2 = await renderArchJsonToPngBuffer(JSON.stringify(variant), { fontsDir });
    expect(png2.length).toBeGreaterThan(2000);
    expect(calls.length).toBe(2); // fresh edge ids: independent computation
    const exportRoutes = new Map(outputs[1]!.map((r) => [r.id, r]));
    for (const [id, route] of canvasRoutes) {
      const twin = exportRoutes.get(id.replace('ac17-', 'ac17b-'));
      expect(twin).toBeDefined();
      expect(twin!.points).toEqual(route.points);
    }

    // Export-layout draw path (what renderDiagramExport uses): same polylines
    // transformed by the export viewport.
    const layout = computeDiagramExportLayout(spec);
    for (const edge of spec.edges) {
      const paths: RecordedPath[] = [];
      const ctx = recordingContext(canvas, paths);
      drawEdge(ctx, edge, nodeById, layout.viewport, false, pres);
      const expected = edge.routed!.points.map((p) => worldToScreen(layout.viewport, p.x, p.y));
      expect(paths[0]).toEqual(expected);
    }
  });
});

describe(`${CHANGE} P8.6 profile-selected router (AC-52)`, () => {
  it(`[${CHANGE}/AC-52] drawing, hit testing and export all use the router the profile selects; default is grid`, () => {
    // The default profile (and no profile) resolve to the built-in grid router.
    expect(DEFAULT_EDGE_ROUTER_ID).toBe('grid');
    expect(resolveEdgeRouter(undefined).id).toBe('grid');
    expect(resolveEdgeRouter(resolveProfile(undefined, undefined)).id).toBe('grid');
    expect(resolveEdgeRouter(resolveProfile(undefined, 'brand')).id).toBe('grid');

    // A marker router under a test id: deterministic marker polylines.
    const routerId = 'test-ac52-marker-router';
    const calls: RouterInput[] = [];
    const marker: EdgeRouter = {
      id: routerId,
      route: (input: RouterInput): RoutedEdge[] => {
        calls.push(input);
        return input.edges.map((e, i) => {
          const y = 10 + 40 * i;
          const points = [
            { x: 10, y },
            { x: 210, y },
          ];
          return {
            id: e.id,
            points,
            sourcePort: points[0]!,
            targetPort: points[points.length - 1]!,
            labelRect: null,
            manual: false,
            style: 'orthogonal' as const,
          };
        });
      },
    };
    registerEdgeRouter(marker);
    REGISTERED.push(routerId);

    const project = parseArchProjectValue({
      name: 'ac52',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'APPLICATION_COMPONENT', name: 'B' },
      ],
      relations: [{ id: 'ac52-e1', type: 'SERVING', source: 'a', target: 'b', label: '' }],
      presentationProfiles: [profileWithRouter('ac52-profile', routerId)],
      views: [
        {
          id: 'default',
          name: 'Default',
          profileId: 'ac52-profile',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 400, y: 0 },
          ],
          viewEdges: [{ relationId: 'ac52-e1' }],
        },
      ],
    });

    // Resolver level: the profile selects the marker router.
    const spec = resolveRenderModel(project);
    expect(calls.length).toBe(1);
    const edge = edgeOf(spec, 'ac52-e1');
    expect(edge.routed).toBeDefined();
    expect(edge.routed!.points).toEqual([
      { x: 10, y: 10 },
      { x: 210, y: 10 },
    ]);

    // Drawing uses the marker implementation.
    const nodeById = new Map(spec.nodes.map((n) => [n.id, n]));
    const pres = resolvePresentation({ profile: resolveProfile(project.presentationProfiles, 'ac52-profile') });
    const paths: RecordedPath[] = [];
    const ctx = recordingContext(napiContext(), paths);
    drawEdge(ctx, edge, nodeById, vp, false, pres);
    expect(paths[0]).toEqual(edge.routed!.points);

    // Hit testing uses the same marker polyline: a point on the marker line hits...
    expect(hitTestEdgeAtWorld(spec, vp, 100, 10)?.id).toBe('ac52-e1');
    // ...while a point on the LEGACY orthogonal line (y=40) but off the marker misses.
    expect(hitTestEdgeAtWorld(spec, vp, 290, 40)).toBeNull();

    // Export uses the same implementation: a fresh edge id forces an
    // independent computation through the headless PNG export path.
    const exportProject = parseArchProjectValue({
      ...project,
      relations: [{ id: 'ac52-x1', type: 'SERVING', source: 'a', target: 'b', label: '' }],
      views: project.views.map((v) => ({ ...v, viewEdges: [{ relationId: 'ac52-x1' }] })),
    });
    return renderArchJsonToPngBuffer(JSON.stringify(exportProject), { fontsDir }).then((png) => {
      expect(png.length).toBeGreaterThan(2000);
      expect(calls.length).toBe(2);
      expect(calls[1]!.edges.map((e) => e.id)).toEqual(['ac52-x1']);
    });
  });
});

describe(`${CHANGE} P8.6 preserved edge semantics at wiring level`, () => {
  it(`[${CHANGE}/AC-18] manual edges are never rerouted; straight stays one segment; self-loops keep the legacy path`, () => {
    const routerId = 'test-semantics-counting-router';
    const { calls } = registerCountingRouter(routerId);
    const project = parseArchProjectValue({
      name: 'semantics',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'APPLICATION_COMPONENT', name: 'B' },
      ],
      relations: [
        { id: 'sem-manual', type: 'SERVING', source: 'a', target: 'b', label: 'm' },
        { id: 'sem-straight', type: 'SERVING', source: 'a', target: 'b', label: 's' },
        { id: 'sem-loop', type: 'SERVING', source: 'a', target: 'a', label: 'l' },
      ],
      presentationProfiles: [profileWithRouter('sem-profile', routerId)],
      views: [
        {
          id: 'default',
          name: 'Default',
          profileId: 'sem-profile',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 400, y: 0 },
          ],
          viewEdges: [
            {
              relationId: 'sem-manual',
              routingMode: 'manual',
              waypoints: [
                { x: 200, y: -50 },
                { x: 300, y: -50 },
              ],
            },
            { relationId: 'sem-straight', routing: 'straight' },
            { relationId: 'sem-loop' },
          ],
        },
      ],
    });
    const spec = resolveRenderModel(project);

    // Manual edge: attached directly, byte-identical to the legacy waypoint
    // path (facing sides e/w at scale 1: A.e = (180,40), B.w = (400,40)).
    const manual = edgeOf(spec, 'sem-manual');
    expect(manual.routed).toBeDefined();
    expect(manual.routed!.manual).toBe(true);
    expect(manual.routed!.labelRect).toBeNull();
    expect(manual.routed!.points).toEqual([
      { x: 180, y: 40 },
      { x: 200, y: -50 },
      { x: 300, y: -50 },
      { x: 400, y: 40 },
    ]);
    // The legacy computeEdgePath on the same edge yields the same screen polyline.
    const nodeById = new Map(spec.nodes.map((n) => [n.id, n]));
    const legacyLike = computeEdgePath(
      { routingMode: 'manual', waypoints: manual.waypoints },
      nodeById.get('a')!,
      nodeById.get('b')!,
      vp,
    );
    expect(manual.routed!.points).toEqual(legacyLike!.points);

    // Straight edge: one segment through the router.
    const straight = edgeOf(spec, 'sem-straight');
    expect(straight.routed).toBeDefined();
    expect(straight.routed!.style).toBe('straight');
    expect(straight.routed!.points.length).toBe(2);

    // Self-loop: no routed geometry attached, legacy path kept.
    expect(edgeOf(spec, 'sem-loop').routed).toBeUndefined();

    // The router was called only for the automatic straight edge.
    expect(calls.length).toBe(1);
    expect(calls[0]!.edges.map((e) => e.id)).toEqual(['sem-straight']);
  });
});

describe(`${CHANGE} P8.1 memo obstacle-context invalidation (integrator fix)`, () => {
  it('a changed node set recomputes routes even when edge signatures are unchanged (room switch)', () => {
    const routerId = 'test-memo-invalidation-router';
    const { calls } = registerCountingRouter(routerId);

    // Document 1: nodes a, b and one edge; the direct route runs along y=40.
    const doc1 = parseArchProjectValue({
      name: 'memo-inv-1',
      elements: [
        { id: 'a', type: 'APPLICATION_COMPONENT', name: 'A' },
        { id: 'b', type: 'APPLICATION_COMPONENT', name: 'B' },
      ],
      relations: [{ id: 'inv-e1', type: 'SERVING', source: 'a', target: 'b', label: '' }],
      presentationProfiles: [profileWithRouter('inv-profile', routerId)],
      views: [
        {
          id: 'default',
          name: 'Default',
          profileId: 'inv-profile',
          viewNodes: [
            { elementId: 'a', x: 0, y: 0 },
            { elementId: 'b', x: 600, y: 0 },
          ],
          viewEdges: [{ relationId: 'inv-e1' }],
        },
      ],
    });
    const spec1 = resolveRenderModel(doc1);
    expect(calls.length).toBe(1);
    const route1 = edgeOf(spec1, 'inv-e1').routed!;
    expect(route1.points).toEqual([
      { x: 180, y: 40 },
      { x: 600, y: 40 },
    ]);

    // Document 2 (room switch): identical edge id and endpoint geometry, but
    // an obstacle node c sits directly on the old route. The edge signature is
    // unchanged, so only the node-set invalidation can force a recompute.
    const doc2 = parseArchProjectValue({
      ...doc1,
      name: 'memo-inv-2',
      elements: [
        ...doc1.elements,
        { id: 'c', type: 'APPLICATION_COMPONENT', name: 'C' },
      ],
      views: doc1.views.map((v) => ({
        ...v,
        viewNodes: [...v.viewNodes, { elementId: 'c', x: 300, y: 0 }],
      })),
    });
    const spec2 = resolveRenderModel(doc2);
    expect(calls.length).toBe(2);
    const route2 = edgeOf(spec2, 'inv-e1').routed!;
    expect(route2.points).not.toEqual(route1.points);
    // The recomputed route detours around c (x 300..480, y 0..80).
    expect(route2.points.some((p) => p.x > 300 && p.x < 480 && p.y > 0 && p.y < 80)).toBe(false);

    // Re-resolving document 2 unchanged recomputes nothing (memo still works
    // within one obstacle context).
    resolveRenderModel(doc2);
    expect(calls.length).toBe(2);
  });
});
