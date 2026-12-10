// SPDX-License-Identifier: AGPL-3.0-only
// [lw-chg-022-opa-graph-policy-as-data] e2e: a policy denial at the save call
// site surfaces the localized reason code in the toast (AC-2), including the
// fail-closed opa.unavailable reason (AC-3). The UI shows the i18n string by
// reason code, never raw Rego. Three viewports each.
import { expect, test, type Page } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

const ROOM = 'lw-chg-022-room';
const CHANGE = 'lw-chg-022-opa-graph-policy-as-data';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

async function dragNodeExpectEdit(page: Page, id: string): Promise<void> {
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
    } catch { /* coordinates went stale; recompute and retry */ }
  }
  await expect(page.locator('#save-label')).toContainText('Unsaved:', { timeout: 5_000 });
}

async function triggerSave(page: Page): Promise<void> {
  await page.evaluate(() => {
    const lw = (window as unknown as { __lw: { collab: { requestPersistToDisk: () => void } } }).__lw;
    lw.collab.requestPersistToDisk();
  });
}

function denySaveWith(page: Page, reasonCode: string): void {
  page.route(`**/api/models/${ROOM}/save`, (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'FORBIDDEN', message: 'Forbidden', details: { reasonCode, rule: 'graph/deny_nesting' } }),
    }),
  );
}

forEachViewport(`[${CHANGE}/AC-2] a graph-rule denial shows the localized reason, not raw Rego`, async ({ page }) => {
  denySaveWith(page, 'policy.graph.nesting');
  await openRoom(page, ROOM);
  await dragNodeExpectEdit(page, 'analyst');
  await triggerSave(page);
  const toast = page.locator('#toast-region .toast-error');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('Save failed:');
  await expect(toast).toContainText('this element must be composed into the required parent');
  // Never raw Rego text in the panel output.
  await expect(toast).not.toContainText('package arch');
  await expect(toast).not.toContainText('rego.v1');
  await expect(toast).not.toContainText('input.resource');
});

forEachViewport(`[${CHANGE}/AC-3] OPA unreachable fails closed with the localized opa.unavailable reason`, async ({ page }) => {
  denySaveWith(page, 'opa.unavailable');
  await openRoom(page, ROOM);
  await dragNodeExpectEdit(page, 'analyst');
  await triggerSave(page);
  const toast = page.locator('#toast-region .toast-error');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('Save failed:');
  await expect(toast).toContainText('the policy service is unavailable; the action was denied');
});
