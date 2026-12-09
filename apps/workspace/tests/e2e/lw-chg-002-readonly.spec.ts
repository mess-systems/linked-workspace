// SPDX-License-Identifier: AGPL-3.0-only
// [lw-chg-002-read-only-mode] e2e for LW-UI-021: with ?readonly=1 (test hook,
// compiled out of production bundles) the session is read-only: every write
// action is disabled at 40% opacity with the reason tooltip, the status bar
// names the mode with an eye icon, and no write goes through.
import { expect, test } from '@playwright/test';
import { BASE, seedModel } from './helpers.js';

const ROOM = 'lw-chg-002-room';
const REASON = 'Read-only: writing is not available';

// Write actions of the registry (collab-app.ts WRITE_ACTION_IDS + context menu).
const WRITE_BUTTONS = [
  'btn-save',
  'btn-add-node',
  'btn-clear',
  'btn-import',
  'btn-view-new',
  'btn-view-rename',
  'btn-connect',
  'btn-time-layer-new',
  'btn-undo',
  'btn-redo',
];

async function openReadOnly(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(`/?readonly=1#model/${ROOM}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(
    () => (window as unknown as { __lw?: unknown }).__lw !== undefined,
    undefined,
    { timeout: 15_000 },
  );
  await expect(page.locator('#collab-readonly')).toBeVisible();
}

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test('[lw-chg-002-read-only-mode/AC-1] create element in read-only mode: no element is created, the button has an accessible name and the reason', async ({ page }) => {
  await openReadOnly(page);
  const before = await page.evaluate(() => (window as unknown as { __lw: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw.collab.ui.spec.nodes.length);

  const btn = page.locator('#btn-add-node');
  await expect(btn).toBeDisabled();
  // Accessible name is kept (from the button text), the tooltip carries the reason.
  const accName = await btn.evaluate((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim());
  expect(accName.length).toBeGreaterThan(0);
  await expect(btn).toHaveAttribute('title', REASON);
  await expect(btn).toHaveCSS('opacity', '0.4');

  // Even a programmatic click on the disabled button creates nothing.
  await page.evaluate(() => (document.getElementById('btn-add-node') as HTMLButtonElement).click());
  const after = await page.evaluate(() => (window as unknown as { __lw: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw.collab.ui.spec.nodes.length);
  expect(after).toBe(before);
});

test('[lw-chg-002-read-only-mode/AC-2] every write action is unavailable and says why; a blocked shortcut shows the reason', async ({ page }) => {
  await openReadOnly(page);
  for (const id of WRITE_BUTTONS) {
    const el = page.locator(`#${id}`);
    await expect(el, id).toBeDisabled();
    await expect(el, `${id} reason`).toHaveAttribute('title', REASON);
    await expect(el, `${id} opacity`).toHaveCSS('opacity', '0.4');
  }
  // Context menu: every entry is a write action, disabled with the reason
  // (the items live in the DOM; applyWriteAccessUi sets their state).
  const items = page.locator('#context-menu button');
  const n = await items.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    await expect(items.nth(i)).toBeDisabled();
    await expect(items.nth(i)).toHaveAttribute('title', REASON);
  }

  // A blocked keyboard write (Ctrl+S) answers with the reason toast.
  await page.keyboard.press('Control+s');
  await expect(page.locator('#toast-region')).toContainText(REASON);
});

test('[lw-chg-002-read-only-mode/AC-3] the status bar names the read-only mode', async ({ page }) => {
  await openReadOnly(page);
  const badge = page.locator('#collab-readonly');
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('read-only');
  // eye icon rendered by the lucide icon set
  await expect(badge.locator('svg')).toBeVisible();

  // Control: without the hook the same room is writable.
  const page2 = await page.context().newPage();
  await page2.goto(`/#model/${ROOM}`);
  await page2.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await expect(page2.locator('#collab-readonly')).toBeHidden();
  await expect(page2.locator('#btn-add-node')).toBeEnabled();
  await page2.close();
});
