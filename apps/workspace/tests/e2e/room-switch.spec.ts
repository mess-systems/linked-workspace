// SPDX-License-Identifier: AGPL-3.0-only
// Item B-04: switching to another room via the sidebar room input reloads the
// app into the new room (#model/<new>); each room keeps its own nodes, and
// switching back restores room A's data.
import { expect, test, type Page } from '@playwright/test';
import { BASE, openRoom, seedModel } from './helpers.js';
import { request } from '@playwright/test';

const ROOM_A = 'b04-room-a';
const ROOM_B = 'b04-room-b';

const ROOM_B_PROJECT = {
  name: 'room-b',
  elements: [{ id: 'web', type: 'APPLICATION_COMPONENT', name: 'Web App' }],
  relations: [],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [{ elementId: 'web', x: 300, y: 300 }],
      viewEdges: [],
    },
  ],
};

async function seedB(): Promise<void> {
  const ctx = await request.newContext({ baseURL: BASE });
  const res = await ctx.post(`/api/models/${ROOM_B}/save`, { data: { project: ROOM_B_PROJECT } });
  expect(res.ok()).toBe(true);
  await ctx.dispose();
}

async function waitConnected(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      (window as unknown as { __lw?: unknown }).__lw !== undefined &&
      document.getElementById('collab-status')?.classList.contains('connected') === true,
    { timeout: 30_000 },
  );
}

async function nodeIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.map((n) => n.id).sort();
  });
}

test.beforeAll(async () => {
  await seedModel(ROOM_A);
  await seedB();
});

test('B-04: room A -> room B reloads with B data; back to A restores A data', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM_A);
  expect(await nodeIds(page)).toEqual(['analyst', 'api', 'db']);

  // Switch to room B via the sidebar room input + Open: a reload happens.
  await page.fill('#room-input', ROOM_B);
  const nav1 = page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 });
  await page.click('#btn-join');
  await nav1;
  await waitConnected(page);
  expect(page.url()).toContain(`#model/${ROOM_B}`);
  expect(await nodeIds(page)).toEqual(['web']);

  // Switch back to A: again a reload, and A's nodes are intact.
  await page.fill('#room-input', ROOM_A);
  const nav2 = page.waitForNavigation({ waitUntil: 'load', timeout: 30_000 });
  await page.click('#btn-join');
  await nav2;
  await waitConnected(page);
  expect(page.url()).toContain(`#model/${ROOM_A}`);
  expect(await nodeIds(page)).toEqual(['analyst', 'api', 'db']);
});
