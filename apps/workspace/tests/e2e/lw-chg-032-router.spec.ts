// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P8.6 e2e: the edge router wired into the live canvas (AC-16 / RTE-5).
 *
 * AC-16 Incremental recompute on drag: WHEN an element is dragged THEN only
 * the routes of its edges change AND the canvas stays responsive.
 *
 * The seed puts three edges entering the west side of one hub node (port
 * spreading is visible), an obstacle node between one source and the hub, and
 * an uninvolved far edge. The test drags one source node with the mouse and
 * reads the routed polylines through the __lw test hook
 * (window.__lw.collab.ui.spec edges carry the in-memory `routed` geometry
 * attached by the resolver-level router wiring).
 */
import { expect, test, type Page } from '@playwright/test';
import { apiContext, nodeCenter, openRoom } from './helpers.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const ROOM = 'lw-chg-032-router-ac16';

/** Whole-gesture budget for the drag below, including the sync waits. */
const DRAG_BUDGET_MS = 4000; // @threshold max

type RoutedPoint = { x: number; y: number };

type Hook = {
  __lw: {
    collab: {
      ui: {
        spec: {
          nodes: { id: string; x: number; y: number }[];
          edges: {
            id: string;
            routed?: { points: RoutedPoint[]; targetPort: RoutedPoint } | null;
          }[];
        };
      };
    };
  };
};

const SEED = {
  name: 'e2e',
  elements: [
    { id: 'src1', type: 'APPLICATION_COMPONENT', name: 'Source One' },
    { id: 'src2', type: 'APPLICATION_COMPONENT', name: 'Source Two' },
    { id: 'src3', type: 'APPLICATION_COMPONENT', name: 'Source Three' },
    { id: 'hub', type: 'SYSTEM_SOFTWARE', name: 'Hub' },
    { id: 'obstacle', type: 'SYSTEM_SOFTWARE', name: 'Obstacle' },
    { id: 'far1', type: 'BUSINESS_ACTOR', name: 'Far One' },
    { id: 'far2', type: 'BUSINESS_ACTOR', name: 'Far Two' },
  ],
  relations: [
    { id: 'r1', type: 'ACCESS', source: 'src1', target: 'hub', label: 'one' },
    { id: 'r2', type: 'ACCESS', source: 'src2', target: 'hub', label: 'two' },
    { id: 'r3', type: 'ACCESS', source: 'src3', target: 'hub', label: 'three' },
    { id: 'r4', type: 'ACCESS', source: 'far1', target: 'far2', label: 'far' },
  ],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'src1', x: 150, y: 100 },
        { elementId: 'src2', x: 150, y: 300 },
        { elementId: 'src3', x: 150, y: 500 },
        { elementId: 'hub', x: 600, y: 300 },
        { elementId: 'obstacle', x: 380, y: 180 },
        { elementId: 'far1', x: 1000, y: 700 },
        { elementId: 'far2', x: 1300, y: 700 },
      ],
      viewEdges: [
        { relationId: 'r1' },
        { relationId: 'r2' },
        { relationId: 'r3' },
        { relationId: 'r4' },
      ],
    },
  ],
};

test.beforeAll(async () => {
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${ROOM}/save`, { data: { project: SEED } });
  expect(res.ok(), `seed save failed: ${res.status()} ${await res.text()}`).toBe(true);
  await ctx.dispose();
});

/** Routed polyline of one edge through the __lw hook, as a stable JSON string. */
async function routeJson(page: Page, edgeId: string): Promise<string> {
  return page.evaluate((id) => {
    const w = (window as unknown as Hook).__lw;
    const edge = w.collab.ui.spec.edges.find((e) => e.id === id);
    if (!edge?.routed) throw new Error(`edge ${id} has no routed geometry`);
    return JSON.stringify(edge.routed.points);
  }, edgeId);
}

async function targetPortY(page: Page, edgeId: string): Promise<number> {
  return page.evaluate((id) => {
    const w = (window as unknown as Hook).__lw;
    const edge = w.collab.ui.spec.edges.find((e) => e.id === id);
    if (!edge?.routed) throw new Error(`edge ${id} has no routed geometry`);
    return edge.routed.targetPort.y;
  }, edgeId);
}

test(`[${CHANGE}/AC-16] dragging a node recomputes only its edges' routes and stays responsive`, async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);

  // Setup sanity: the router is active in the live canvas - every edge carries
  // routed geometry, and the three edges entering the hub's west side hold
  // three distinct spread target ports.
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      const edges = w.collab.ui.spec.edges;
      return edges.length === 4 && edges.every((e) => !!e.routed && e.routed.points.length >= 2);
    },
    undefined,
    { timeout: 10_000 },
  );
  const portYs = await Promise.all([targetPortY(page, 'r1'), targetPortY(page, 'r2'), targetPortY(page, 'r3')]);
  expect(new Set(portYs).size).toBe(3);

  const before = {
    r1: await routeJson(page, 'r1'),
    r2: await routeJson(page, 'r2'),
    r3: await routeJson(page, 'r3'),
    r4: await routeJson(page, 'r4'),
  };
  const src2Before = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.id === 'src2')!;
  });

  // Drag src2 with the mouse; time the whole gesture plus the sync wait.
  const from = await nodeCenter(page, 'src2');
  const t0 = Date.now();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y + 120, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(
    (start) => {
      const w = (window as unknown as Hook).__lw;
      const n = w.collab.ui.spec.nodes.find((x) => x.id === 'src2');
      return !!n && Math.hypot(n.x - start.x, n.y - start.y) > 50;
    },
    { x: src2Before.x, y: src2Before.y },
    { timeout: 10_000 },
  );
  const elapsed = Date.now() - t0;
  expect(elapsed, `drag gesture took ${elapsed}ms`).toBeLessThan(DRAG_BUDGET_MS);

  // The dragged node's edge was re-routed...
  const afterR2 = await routeJson(page, 'r2');
  expect(afterR2).not.toBe(before.r2);
  // ...and every uninvolved edge kept its route byte-identical (P8.1 memo):
  // the far edge (required) and the two other hub edges (same signatures).
  expect(await routeJson(page, 'r4')).toBe(before.r4);
  expect(await routeJson(page, 'r1')).toBe(before.r1);
  expect(await routeJson(page, 'r3')).toBe(before.r3);

  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
});
