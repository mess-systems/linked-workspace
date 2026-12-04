// SPDX-License-Identifier: AGPL-3.0-only
// Two clients in one room: changes sync both ways, and each client keeps its
// own active view (phase-1 item 1.2) — switching views on A never changes B.
import { expect, test } from '@playwright/test';
import { openRoom, seedModel, lw } from './helpers.js';

const ROOM = 'e2e-room-collab';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test('two clients see each other\'s changes; active view is per-client', async ({ browser }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  await openRoom(pageA, ROOM);
  await openRoom(pageB, ROOM);

  // A adds a node through the UI: Node menu -> first type -> click on canvas.
  await pageA.click('#btn-add-node');
  await pageA.locator('#node-type-dropdown .dropdown-item').first().click();
  const canvasBox = await pageA.locator('#canvas').boundingBox();
  await pageA.mouse.click(canvasBox!.x + canvasBox!.width * 0.5, canvasBox!.y + canvasBox!.height * 0.25);

  // B sees the new node without reload.
  await pageB.waitForFunction(
    () => {
      const w = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw;
      return (w?.collab.ui.spec.nodes.length ?? 0) === 4;
    },
    undefined,
    { timeout: 15_000 },
  );

  // Active view is local: A switches to Data Flow; B stays on Default View.
  const beforeB = (await lw(pageB)).collab.ui.activeViewId;
  await pageA.selectOption('#view-select', 'data-flow');
  await pageA.waitForFunction(
    () =>
      (window as unknown as { __lw?: { collab: { ui: { activeViewId: string } } } }).__lw?.collab.ui
        .activeViewId === 'data-flow',
  );
  const afterB = (await lw(pageB)).collab.ui.activeViewId;
  expect(afterB).toBe(beforeB);
  expect(afterB).toBe('default');

  // And the shared doc was not written by the view switch.
  const metaActive = await pageB.evaluate(() => {
    const w = (window as unknown as { __lw: { ydoc: { getMap: (k: string) => Map<string, unknown> } } }).__lw;
    return w.ydoc.getMap('meta').get('activeViewId');
  });
  expect(metaActive).toBe('default');

  // A switched to the empty data-flow view (0 nodes); B stays on default (4 nodes: seed 3 + A's new one).
  const nodesA = (await lw(pageA)).collab.ui.spec.nodes.length;
  const nodesB = (await lw(pageB)).collab.ui.spec.nodes.length;
  expect(nodesA).toBe(0);
  expect(nodesB).toBe(4);

  await ctxA.close();
  await ctxB.close();
});
