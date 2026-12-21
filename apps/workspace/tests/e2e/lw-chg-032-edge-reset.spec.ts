// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P6 e2e: one-click reset of manual edge bends.
 *
 * AC-6  Straighten resets bends in one step; Ctrl+Z restores them.
 * AC-7  A drag on an unselected edge selects it without bending.
 * AC-8  Escape during a waypoint drag returns the waypoint to its start.
 * AC-9  Double click on a waypoint removes it.
 * AC-10 The toolbar buttons match the design system and work from the keyboard.
 * AC-11 The toolbar stays fully visible when the label point is off-canvas.
 *
 * All tests use a vertical seed (app above db) so the r1 route is a single
 * clean vertical line; every coordinate comes from the __lw test hooks.
 * Each test uses its own room so a failure never cascades.
 */
import { expect, test, type Page } from '@playwright/test';
import { apiContext, openRoom, setTheme } from './helpers.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

type EdgeState = {
  id: string;
  routing?: 'orthogonal' | 'straight';
  routingMode?: 'auto' | 'manual';
  waypoints?: { x: number; y: number }[];
  sourceHandle?: string;
  targetHandle?: string;
};

type Hook = {
  __lw: {
    collab: {
      ui: {
        selected: Set<string>;
        routeEdit: { edgeId: string; dragWaypoint: number | null } | null;
        spec: { edges: EdgeState[] };
      };
    };
    edgeScreenPoint: (edgeId: string) => { x: number; y: number } | null;
    worldToClient: (x: number, y: number) => { x: number; y: number };
    edgeLabelClientPoint: (edgeId: string) => { x: number; y: number } | null;
  };
};

/** Vertical layout: app above db, so r1 is one clean vertical line. */
const SEED_RESET = {
  name: 'e2e',
  elements: [
    { id: 'app', type: 'APPLICATION_COMPONENT', name: 'App' },
    { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Catalog DB' },
    { id: 'user', type: 'BUSINESS_ACTOR', name: 'User' },
  ],
  relations: [{ id: 'r1', type: 'ACCESS', source: 'app', target: 'db', label: 'SQL' }],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'app', x: 300, y: 160 },
        { elementId: 'db', x: 300, y: 520 },
        { elementId: 'user', x: 700, y: 160 },
      ],
      viewEdges: [{ relationId: 'r1' }],
    },
  ],
};

const ROOMS = {
  ac6: 'lw-chg-032-rst-ac6',
  ac7: 'lw-chg-032-rst-ac7',
  ac8: 'lw-chg-032-rst-ac8',
  ac9: 'lw-chg-032-rst-ac9',
  ac10: 'lw-chg-032-rst-ac10',
  ac11: 'lw-chg-032-rst-ac11',
} as const;

test.beforeAll(async () => {
  const ctx = await apiContext();
  for (const room of Object.values(ROOMS)) {
    const res = await ctx.post(`/api/models/${room}/save`, { data: { project: SEED_RESET } });
    expect(res.ok(), `seed save failed for ${room}: ${res.status()} ${await res.text()}`).toBe(true);
  }
  await ctx.dispose();
});

async function edgeState(page: Page, id = 'r1'): Promise<EdgeState> {
  return page.evaluate((edgeId) => {
    const w = (window as unknown as Hook).__lw;
    const e = w.collab.ui.spec.edges.find((x) => x.id === edgeId);
    if (!e) throw new Error(`edge ${edgeId} not found`);
    return e;
  }, id);
}

/** Select r1 by clicking its drawn line, then wait for the selection. */
async function selectEdge(page: Page): Promise<void> {
  const pt = await page.evaluate(() => (window as unknown as Hook).__lw.edgeScreenPoint('r1'));
  if (!pt) throw new Error('no edge point');
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has('r1');
    },
    undefined,
    { timeout: 10_000 },
  );
}

/** Enter Edit path mode on the selected edge and wait for the seeded waypoint. */
async function enterEditPath(page: Page): Promise<{ x: number; y: number }> {
  await page.click('#sel-route-manual');
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      const e = w.collab.ui.spec.edges.find((x) => x.id === 'r1');
      return e?.routingMode === 'manual' && (e.waypoints ?? []).length === 1;
    },
    undefined,
    { timeout: 10_000 },
  );
  const wp = (await edgeState(page)).waypoints![0]!;
  return { x: wp.x, y: wp.y };
}

test(`[${CHANGE}/AC-6] Straighten resets bends in one step and Ctrl+Z restores them`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac6);
  await selectEdge(page);
  const start = await enterEditPath(page);

  // Bend the route: drag the seeded waypoint sideways.
  const from = await page.evaluate(
    (p) => (window as unknown as Hook).__lw.worldToClient(p.x, p.y),
    start,
  );
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 140, from.y + 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(
    (s) => {
      const w = (window as unknown as Hook).__lw;
      const e = w.collab.ui.spec.edges.find((x) => x.id === 'r1');
      const wp = e?.waypoints?.[0];
      return !!wp && Math.hypot(wp.x - s.x, wp.y - s.y) > 40;
    },
    start,
    { timeout: 10_000 },
  );
  const bent = (await edgeState(page)).waypoints![0]!;

  // Let the undo capture window (400 ms) pass so Straighten is its own step.
  await page.waitForTimeout(600);
  await page.click('#sel-route-straighten');
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      const e = w.collab.ui.spec.edges.find((x) => x.id === 'r1');
      return e?.routing === 'straight' && !e.routingMode && (e.waypoints ?? []).length === 0;
    },
    undefined,
    { timeout: 10_000 },
  );
  const reset = await edgeState(page);
  // Straighten also resets both handles to the facing sides (vertical pair).
  expect(reset.sourceHandle).toBe('s');
  expect(reset.targetHandle).toBe('n');

  // One Ctrl+Z restores the bent manual route (one action, one undo step).
  await page.keyboard.press('Control+z');
  await page.waitForFunction(
    (b) => {
      const w = (window as unknown as Hook).__lw;
      const e = w.collab.ui.spec.edges.find((x) => x.id === 'r1');
      const wp = e?.waypoints?.[0];
      return (
        e?.routingMode === 'manual' &&
        !e.routing &&
        !!wp &&
        Math.hypot(wp.x - b.x, wp.y - b.y) < 2
      );
    },
    bent,
    { timeout: 10_000 },
  );
});

test(`[${CHANGE}/AC-7] a drag on an unselected edge selects it without bending`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac7);
  const pt = await page.evaluate(() => (window as unknown as Hook).__lw.edgeScreenPoint('r1'));
  if (!pt) throw new Error('no edge point');
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  await page.mouse.move(pt.x + 60, pt.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has('r1');
    },
    undefined,
    { timeout: 10_000 },
  );
  const e = await edgeState(page);
  expect(e.routingMode ?? null).toBeNull();
  expect(e.routing ?? null).toBeNull();
  expect((e.waypoints ?? []).length).toBe(0);
});

test(`[${CHANGE}/AC-8] Escape during a waypoint drag returns the waypoint to its start`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac8);
  await selectEdge(page);
  const start = await enterEditPath(page);

  const from = await page.evaluate(
    (p) => (window as unknown as Hook).__lw.worldToClient(p.x, p.y),
    start,
  );
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 150, from.y, { steps: 6 });
  // The drag has moved the waypoint away from its start.
  await page.waitForFunction(
    (s) => {
      const w = (window as unknown as Hook).__lw;
      const wp = w.collab.ui.spec.edges.find((x) => x.id === 'r1')?.waypoints?.[0];
      return !!wp && Math.hypot(wp.x - s.x, wp.y - s.y) > 40;
    },
    start,
    { timeout: 10_000 },
  );
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForFunction(
    (s) => {
      const w = (window as unknown as Hook).__lw;
      const e = w.collab.ui.spec.edges.find((x) => x.id === 'r1');
      const wp = e?.waypoints?.[0];
      return !!wp && Math.hypot(wp.x - s.x, wp.y - s.y) < 2 && w.collab.ui.routeEdit?.dragWaypoint == null;
    },
    start,
    { timeout: 10_000 },
  );
});

test(`[${CHANGE}/AC-9] double click on a waypoint removes it`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac9);
  await selectEdge(page);
  const start = await enterEditPath(page);
  const at = await page.evaluate(
    (p) => (window as unknown as Hook).__lw.worldToClient(p.x, p.y),
    start,
  );
  await page.mouse.dblclick(at.x, at.y);
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      const e = w.collab.ui.spec.edges.find((x) => x.id === 'r1');
      return e?.routingMode === 'manual' && (e.waypoints ?? []).length === 0;
    },
    undefined,
    { timeout: 10_000 },
  );
});

test(`[${CHANGE}/AC-10] toolbar buttons match the design system and work from the keyboard`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac10);
  await selectEdge(page);

  const ids = ['sel-route-straighten', 'sel-route-elbow', 'sel-route-manual'] as const;
  const icons = ['minus', 'corner-down-right', 'route'] as const;
  for (let i = 0; i < ids.length; i++) {
    const btn = page.locator(`#${ids[i]}`);
    await expect(btn).toBeVisible();
    // Same design-system classes as the existing header icon buttons (the
    // active routing button additionally carries the `active` state class).
    const cls = await btn.getAttribute('class');
    expect(cls?.startsWith('btn btn-icon')).toBe(true);
    // The lucide icon is injected and carries its data-icon name.
    const svg = btn.locator('svg.lw-icon');
    await expect(svg).toHaveCount(1);
    expect(await svg.getAttribute('data-icon')).toBe(icons[i]);
    // Accessible name present for screen readers.
    expect(await btn.getAttribute('aria-label')).toBeTruthy();
  }

  // Keyboard: Enter on the focused Edit path button activates it (the global
  // Enter shortcut must not shadow a focused button).
  await page.focus('#sel-route-manual');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () => (window as unknown as Hook).__lw.collab.ui.routeEdit !== null,
    undefined,
    { timeout: 10_000 },
  );
  await page.keyboard.press('Escape');

  // Dark theme: the same buttons keep the design-system look.
  await setTheme(page, 'dark');
  await selectEdge(page);
  for (const id of ids) {
    const btn = page.locator(`#${id}`);
    await expect(btn).toBeVisible();
    expect((await btn.getAttribute('class'))?.startsWith('btn btn-icon')).toBe(true);
    await expect(btn.locator('svg.lw-icon')).toHaveCount(1);
  }
});

test(`[${CHANGE}/AC-11] the toolbar stays fully visible when the label point is off-canvas`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac11);
  await selectEdge(page);
  await expect(page.locator('#selection-toolbar')).toBeVisible();

  // Pan the content down (middle-drag) until the edge label point lies below
  // the visible canvas; the toolbar must clamp to stay fully visible. The drag
  // must start on the canvas itself, not on an overlay (the toolbar sits near
  // the label point), so pick a point where elementFromPoint is the canvas.
  const canvasBox = await page.locator('#canvas').boundingBox();
  if (!canvasBox) throw new Error('no canvas box');
  const start = await page.evaluate(() => {
    const canvas = document.getElementById('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const candidates: [number, number][] = [
      [0.12, 0.12],
      [0.88, 0.12],
      [0.12, 0.4],
      [0.88, 0.4],
      [0.5, 0.08],
    ];
    for (const [fx, fy] of candidates) {
      const x = rect.left + rect.width * fx!;
      const y = rect.top + rect.height * fy!;
      if (document.elementFromPoint(x, y) === canvas) return { x, y };
    }
    throw new Error('no canvas-only point found');
  });
  for (let i = 0; i < 10; i++) {
    const label = await page.evaluate(() => (window as unknown as Hook).__lw.edgeLabelClientPoint('r1'));
    if (label && label.y > canvasBox.y + canvasBox.height + 30) break;
    await page.mouse.move(start.x, start.y);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(start.x, start.y + 240, { steps: 6 });
    await page.mouse.up({ button: 'middle' });
  }
  const label = await page.evaluate(() => (window as unknown as Hook).__lw.edgeLabelClientPoint('r1'));
  expect(label!.y).toBeGreaterThan(canvasBox.y + canvasBox.height);

  const bar = await page.locator('#selection-toolbar').boundingBox();
  expect(bar).not.toBeNull();
  // Fully inside the canvas on all four sides (the clamp contract).
  expect(bar!.x).toBeGreaterThanOrEqual(canvasBox.x - 1);
  expect(bar!.y).toBeGreaterThanOrEqual(canvasBox.y - 1);
  expect(bar!.x + bar!.width).toBeLessThanOrEqual(canvasBox.x + canvasBox.width + 1);
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(canvasBox.y + canvasBox.height + 1);
});
