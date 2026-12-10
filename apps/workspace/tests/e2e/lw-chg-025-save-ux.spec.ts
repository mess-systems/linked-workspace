// SPDX-License-Identifier: AGPL-3.0-only
// [lw-chg-025-save-ux-and-layer-kind-policy] e2e: affordance-gated save (AC-2),
// Unsaved chip + changed-items list (AC-3), discard resync without reload
// (AC-4), actionable failure toast (AC-5). Three viewports each.
import { expect, test, type Page } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

const ROOM = 'lw-chg-025-room';
const CHANGE = 'lw-chg-025-save-ux-and-layer-kind-policy';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

async function openReadOnly(page: Page): Promise<void> {
  await page.goto(`/?readonly=1#model/${ROOM}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(() => (window as unknown as { __lw?: unknown }).__lw !== undefined, undefined, { timeout: 15_000 });
  await expect(page.locator('#collab-readonly')).toBeVisible();
}

async function dragNode(page: Page, id: string): Promise<void> {
  const pt = await nodeCenter(page, id);
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  // Drag up-left: repeated drags keep the node clear of the tool island.
  await page.mouse.move(pt.x - 40, pt.y - 30, { steps: 5 });
  await page.mouse.up();
}

/** Drag that must produce an unsaved edit; retries with fresh coordinates
 *  because fit-view can shift the canvas transform after load. */
async function dragNodeExpectEdit(page: Page, id: string): Promise<void> {
  // Let the fit-view transform settle after open.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  for (let attempt = 0; attempt < 3; attempt++) {
    await dragNode(page, id);
    try {
      await expect(page.locator('#save-label')).toContainText('Unsaved:', { timeout: 1_500 });
      return;
    } catch { /* coordinates went stale; recompute and retry */ }
  }
  await expect(page.locator('#save-label')).toContainText('Unsaved:', { timeout: 5_000 });
}

forEachViewport(`[${CHANGE}/AC-2] blocked target: Save disabled with localized reason, no divergence accumulates`, async ({ page }) => {
  await openReadOnly(page);
  const save = page.locator('#btn-save');
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute('title', /Read-only: writing is not available/);
  // Mutation check: a drag attempt must not accumulate unsaved divergence.
  await dragNode(page, 'api');
  await expect(page.locator('#save-label')).not.toContainText('Unsaved');
  await expect(page.locator('#save-changes')).toBeHidden();
  await expect(page.locator('#btn-add-node')).toBeDisabled();
});

forEachViewport(`[${CHANGE}/AC-3] chip shows Unsaved: N changes with the changed-items list; save returns to Saved`, async ({ page }) => {
  await openRoom(page, ROOM);
  await expect(page.locator('#btn-save')).toBeEnabled();
  // 'analyst' stays clear of the floating tool island at every viewport.
  await dragNodeExpectEdit(page, 'analyst');
  await expect(page.locator('#save-label')).toContainText('Unsaved: 1 change');
  const panel = page.locator('#save-changes');
  // Default closed: the chip label alone signals unsaved state (Q-01).
  await expect(panel).toBeHidden();
  await page.click('#btn-save-changes');
  await expect(panel).toBeVisible();
  await expect(page.locator('#save-changes-count')).toContainText('Unsaved: 1 change');
  await expect(page.locator('#save-changes-list li').first()).toContainText('view:default');
  await page.click('#btn-save');
  await expect(page.locator('#save-label')).toContainText('Saved');
  await expect(panel).toBeHidden();
});

forEachViewport(`[${CHANGE}/AC-4] Discard resyncs local state to the server revision without a page reload`, async ({ page }) => {
  await openRoom(page, ROOM);
  await page.evaluate(() => {
    (window as unknown as { __noReload?: number }).__noReload = 1;
  });
  const before = await page.evaluate(() => {
    const lw = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; x: number; y: number }[] } } } } }).__lw;
    const n = lw.collab.ui.spec.nodes.find((n) => n.id === 'analyst');
    return n ? { x: n.x, y: n.y } : null;
  });
  await dragNodeExpectEdit(page, 'analyst');
  await page.click('#btn-save-changes');
  await expect(page.locator('#save-changes')).toBeVisible();
  await page.click('#btn-discard');
  await expect(page.locator('#save-label')).toContainText('Saved');
  await expect(page.locator('#save-changes')).toBeHidden();
  const after = await page.evaluate(() => {
    const lw = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; x: number; y: number }[] } } } } }).__lw;
    const n = lw.collab.ui.spec.nodes.find((n) => n.id === 'analyst');
    return n ? { x: n.x, y: n.y } : null;
  });
  expect(after).toEqual(before);
  // Recovery happened without a reload.
  await expect(page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).resolves.toBe(1);
});

forEachViewport(`[${CHANGE}/AC-5] a policy-denied save shows an actionable toast: localized reason, layer, Retry/Discard/Switch-layer`, async ({ page }) => {
  await page.route(`**/api/models/${ROOM}/save`, (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'FORBIDDEN', message: 'Forbidden', details: { reasonCode: 'policy.write.baseAgentOnly' } }),
    }),
  );
  await openRoom(page, ROOM);
  await dragNodeExpectEdit(page, 'analyst');
  // Trigger the save programmatically (the button also works when enabled).
  await page.evaluate(() => {
    const lw = (window as unknown as { __lw: { collab: { requestPersistToDisk: () => void } } }).__lw;
    lw.collab.requestPersistToDisk();
  });
  const toast = page.locator('#toast-region .toast-error');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('Save failed:');
  await expect(toast).toContainText('the base model is writable by the diagram agent only');
  await expect(toast).toContainText('layer base');
  await expect(toast.locator('[data-testid="toast-retry"]')).toBeVisible();
  await expect(toast.locator('[data-testid="toast-discard"]')).toBeVisible();
  await expect(toast.locator('[data-testid="toast-switch-layer"]')).toBeVisible();
  // No dead-end: Discard recovers to the server revision in the same page.
  await toast.locator('[data-testid="toast-discard"]').click();
  await expect(page.locator('#save-label')).toContainText('Saved');
});
