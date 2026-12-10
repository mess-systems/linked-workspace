// SPDX-License-Identifier: AGPL-3.0-only
// [lw-chg-026-room-view-switch-state] e2e: per-room save state on room switch
// (AC-1, AC-2), minimap hidden for empty views in the same frame batch (AC-3),
// canvas/minimap same-revision pixel assertion across view switches (AC-4).
// Three viewports each.
import { expect, test, type Page } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { apiContext, nodeCenter, openRoom, seedModel } from './helpers.js';

const A = 'lw-chg-026-room-a';
const B = 'lw-chg-026-room-b';
const C = 'lw-chg-026-room-c';
const CHANGE = 'lw-chg-026-room-view-switch-state';

/** Two non-empty views with different layouts, for the AC-4 pixel assertion. */
const TWO_VIEW_PROJECT = {
  name: 'two-views',
  elements: [
    { id: 'analyst', type: 'BUSINESS_ACTOR', name: 'Analyst' },
    { id: 'api', type: 'APPLICATION_COMPONENT', name: 'API Gateway' },
  ],
  relations: [],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'analyst', x: 100, y: 100 },
        { elementId: 'api', x: 500, y: 100 },
      ],
      viewEdges: [],
    },
    {
      id: 'alt',
      name: 'Alt View',
      viewNodes: [
        { elementId: 'api', x: 100, y: 400 },
        { elementId: 'analyst', x: 500, y: 400 },
      ],
      viewEdges: [],
    },
  ],
};

test.beforeAll(async () => {
  await seedModel(A);
  await seedModel(B);
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${C}/save`, { data: { project: TWO_VIEW_PROJECT } });
  expect(res.ok(), `seed ${C} failed: ${res.status()}`).toBe(true);
  await ctx.dispose();
});

async function dragUpLeft(page: Page, id: string): Promise<void> {
  // Let the fit-view transform settle after open.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  for (let attempt = 0; attempt < 3; attempt++) {
    const pt = await nodeCenter(page, id);
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.down();
    await page.mouse.move(pt.x - 40, pt.y - 30, { steps: 5 });
    await page.mouse.up();
    try {
      await expect(page.locator('#save-label')).toContainText('Unsaved:', { timeout: 1_500 });
      return;
    } catch { /* coordinates went stale; retry */ }
  }
  await expect(page.locator('#save-label')).toContainText('Unsaved:', { timeout: 5_000 });
}

async function topbar(page: Page): Promise<{ label: string; dotHidden: boolean; wrapHidden: boolean }> {
  return page.evaluate(() => ({
    label: document.getElementById('save-label')?.textContent ?? '',
    dotHidden: !!document.getElementById('save-dot')?.hidden,
    wrapHidden: !!document.getElementById('save-changes-wrap')?.hidden,
  }));
}

/** Full reload into another room (a hash-only goto would not reload). */
async function switchRoom(page: Page, room: string): Promise<void> {
  await page.goto(`/?room=${encodeURIComponent(room)}#model/${room}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await waitSettled(page);
}

async function waitSettled(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as { __lw?: unknown }).__lw !== undefined, undefined, { timeout: 15_000 });
  // Wait until baseline + sync + reconcile have run (label is not the transient 'Save').
  await page.waitForTimeout(1_200);
}

forEachViewport(`[${CHANGE}/AC-1] dirty room A -> clean room B shows Saved; back to A restores the chip`, async ({ page }) => {
  // Give room B a stale unsaved flag: edit on the page, then persist via the
  // API (no client flips the shared flag), so disk == doc but the flag is false.
  await openRoom(page, B);
  await dragUpLeft(page, 'analyst');
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${B}/save`, { data: {} });
  expect(res.ok()).toBe(true);
  await ctx.dispose();

  // Dirty room A, then switch to B (full navigation, same as the nav click).
  await switchRoom(page, A);
  await dragUpLeft(page, 'analyst');
  const dirtyA = await topbar(page);
  expect(dirtyA.label).toContain('Unsaved:');
  expect(dirtyA.wrapHidden).toBe(false);

  await switchRoom(page, B);
  const cleanB = await topbar(page);
  // AC-1: clean room B shows Saved — no unsaved dot, no chip, label agrees.
  expect(cleanB.label).toContain('Saved');
  expect(cleanB.dotHidden).toBe(true);
  expect(cleanB.wrapHidden).toBe(true);

  // Returning to A restores its own unsaved chip with the correct count.
  await switchRoom(page, A);
  const backA = await topbar(page);
  expect(backA.label).toContain('Unsaved: 1 change');
  expect(backA.dotHidden).toBe(false);
  expect(backA.wrapHidden).toBe(false);
});

forEachViewport(`[${CHANGE}/AC-2] dirty A and dirty B each keep their own count; Discard in B never touches A`, async ({ page }) => {
  await switchRoom(page, A);
  await dragUpLeft(page, 'analyst');

  await switchRoom(page, B);
  // B was re-seeded? No: B still has the API-saved state from AC-1 (clean).
  // Dirty it now.
  await dragUpLeft(page, 'analyst');
  expect((await topbar(page)).label).toContain('Unsaved: 1 change');

  // Discard in B.
  await page.click('#btn-save-changes');
  await page.click('#btn-discard');
  await expect(page.locator('#save-label')).toContainText('Saved');

  // Back to A: its local edits are untouched by B's discard.
  await switchRoom(page, A);
  const backA = await topbar(page);
  expect(backA.label).toContain('Unsaved: 1 change');
  expect(backA.wrapHidden).toBe(false);
});

forEachViewport(`[${CHANGE}/AC-3] switching to an empty view hides the minimap in the same frame batch`, async ({ page }) => {
  await switchRoom(page, A);
  await expect(page.locator('#minimap')).toBeVisible();

  await page.selectOption('#view-select', 'data-flow');
  // Same frame batch: two rAFs after the switch, canvas and minimap agree.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#minimap')).toBeHidden();
  const rev = await page.evaluate(() => {
    const lw = (window as unknown as { __lw: { collab: { ui: { specRevision: number; spec: { nodes: unknown[] } }; minimapRevision: number } } }).__lw;
    return { spec: lw.collab.ui.specRevision, mm: lw.collab.minimapRevision, nodes: lw.collab.ui.spec.nodes.length };
  });
  expect(rev.nodes).toBe(0);
  expect(rev.mm).toBe(rev.spec);

  // Switching back to a non-empty view shows a minimap again.
  await page.selectOption('#view-select', 'default');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#minimap')).toBeVisible();
  const rev2 = await page.evaluate(() => {
    const lw = (window as unknown as { __lw: { collab: { ui: { specRevision: number }; minimapRevision: number } } }).__lw;
    return { spec: lw.collab.ui.specRevision, mm: lw.collab.minimapRevision };
  });
  expect(rev2.mm).toBe(rev2.spec);
});

forEachViewport(`[${CHANGE}/AC-4] view switch never paints a stale frame: minimap pixels track the view revision`, async ({ page }) => {
  await switchRoom(page, C);
  await expect(page.locator('#minimap')).toBeVisible();

  const snap = () =>
    page.evaluate(() => {
      const mm = document.getElementById('minimap') as HTMLCanvasElement;
      const main = document.getElementById('canvas') as HTMLCanvasElement;
      const lw = (window as unknown as { __lw: { collab: { ui: { specRevision: number }; minimapRevision: number } } }).__lw;
      return { mmHash: mm.toDataURL(), mainHash: main.toDataURL(), spec: lw.collab.ui.specRevision, mmRev: lw.collab.minimapRevision };
    });

  const v1 = await snap();
  expect(v1.mmRev).toBe(v1.spec);

  await page.selectOption('#view-select', 'alt');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const v2 = await snap();
  expect(v2.mmRev).toBe(v2.spec);
  // Pixel assertion: the minimap (and canvas) changed with the view — no previous-view frame.
  expect(v2.mmHash).not.toBe(v1.mmHash);
  expect(v2.mainHash).not.toBe(v1.mainHash);
  expect(v2.spec).toBeGreaterThan(v1.spec);

  await page.selectOption('#view-select', 'default');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const v3 = await snap();
  expect(v3.mmRev).toBe(v3.spec);
  // Back on the first view the minimap changed again (no stale 'alt' frame).
  expect(v3.mmHash).not.toBe(v2.mmHash);
});
