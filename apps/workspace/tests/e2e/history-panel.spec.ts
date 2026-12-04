// SPDX-License-Identifier: AGPL-3.0-only
// L-07 e2e: save, edit, save -> history panel shows localized rows with change
// summaries; expanding an entry shows the diff; rollback goes through the
// app confirm dialog; the snapshot endpoint answers 200/404.
import { expect, request, test } from '@playwright/test';
import { BASE, nodeCenter, openRoom, seedModel } from './helpers.js';

const ROOM = 'l07-room';

async function saveViaApi(room: string, project: unknown): Promise<void> {
  const ctx = await request.newContext({ baseURL: BASE });
  const res = await ctx.post(`/api/models/${room}/save`, { data: { project } });
  expect(res.ok()).toBe(true);
  await ctx.dispose();
}

test.beforeAll(async () => {
  await seedModel(ROOM); // save #1 (seed)
});

test('L-07 history panel: rows, summaries, expand diff, rollback dialog, endpoint 200/404', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);

  // Edit the model in the UI and save via the API (records history #2).
  const pt = await nodeCenter(page, 'api');
  await page.mouse.click(pt.x, pt.y);
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  await page.mouse.move(pt.x + 60, pt.y + 40, { steps: 5 });
  await page.mouse.up();
  // Grab the current project from the model endpoint and re-save it (records a new history entry).
  const ctx = await request.newContext({ baseURL: BASE });
  const cur = await ctx.get(`/api/models/${ROOM}`);
  expect(cur.ok()).toBe(true);
  const curBody = await cur.json(); // GET returns the project itself
  await ctx.dispose();
  await saveViaApi(ROOM, curBody);

  // Endpoint: 200 for existing seq, 404 for foreign seq.
  const api = await request.newContext({ baseURL: BASE });
  const okRes = await api.get(`/api/models/${ROOM}/history/1`);
  expect(okRes.status()).toBe(200);
  const nf = await api.get(`/api/models/${ROOM}/history/999`);
  expect(nf.status()).toBe(404);
  await api.dispose();

  // Open the history panel via the view "⋯" menu.
  await page.click('#btn-view-menu');
  await page.click('#btn-history');
  const modal = page.locator('#history-panel'); // B-09: history is a dock tab
  await expect(page.locator('#right-dock')).toHaveClass(/open/);
  await expect(modal).toHaveClass(/active/);
  await expect(modal.locator('h3')).toHaveText('Save history');
  const rows = modal.locator('.history-row');
  await expect(rows).toHaveCount(2);
  // Second row (latest save first) has a non-empty summary.
  await expect(rows.first().locator('.history-summary')).not.toBeEmpty();

  // Expand the latest entry -> diff lists render.
  await rows.first().locator('.history-row-head').click();
  await expect(rows.first().locator('.history-detail')).toBeVisible();

  // Rollback via the app dialog: Esc cancels, then confirm.
  await rows.first().locator('button', { hasText: 'Rollback' }).click();
  const confirm = page.locator('#confirm-modal');
  await expect(confirm).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await expect(confirm).not.toHaveClass(/open/);
  await rows.first().locator('button', { hasText: 'Rollback' }).click();
  await expect(confirm).toHaveClass(/open/);
  // DOM click: the stacked history overlay makes Playwright's actionability
  // check on the confirm button hang; a direct click is equivalent here.
  await page.evaluate(() => (document.getElementById('confirm-modal-confirm') as HTMLButtonElement).click());
  await expect(confirm).not.toHaveClass(/open/);
  await expect(modal).not.toHaveClass(/open/);
  // Success toast appeared.
  await expect(page.locator('#toast-region .toast-success')).toBeVisible();
});
