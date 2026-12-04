// SPDX-License-Identifier: AGPL-3.0-only
// L-05: sidebar collapses via chevron / Ctrl+B / palette, canvas widens,
// state persists across reload; below 1100px it starts collapsed.
import { expect, test } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { openRoom, seedModel } from './helpers.js';

const ROOM = 'l05-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

async function canvasWidth(page: import('@playwright/test').Page): Promise<number> {
  const box = await page.locator('#diagram-pane').boundingBox();
  return box!.width;
}

forEachViewport('L-05 collapse via Ctrl+B widens the canvas and persists after reload', async ({ viewport, page }) => {
  await openRoom(page, ROOM);
  // Start expanded explicitly (clear any stored state from the narrow default).
  await page.evaluate(() => localStorage.setItem('linked-workspace.nav-collapsed', '0'));
  await page.reload();
  await openRoom(page, ROOM);
  const btn = page.locator('#btn-toggle-nav');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  const wide = await canvasWidth(page);
  const navWide = (await page.locator('#workspace-nav').boundingBox())!.width;

  await page.keyboard.press('Control+b');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#workspace-nav')).toHaveClass(/collapsed/);
  const narrow = await canvasWidth(page);
  const navCollapsed = (await page.locator('#workspace-nav').boundingBox())!.width;
  expect(narrow).toBeGreaterThan(wide); // canvas took the freed width
  // B-07 (Figma frame 18): the collapsed rail is 48px, so the canvas gains
  // exactly navWide - 48 pixels.
  expect(navCollapsed).toBe(48);
  expect(narrow - wide).toBeCloseTo(navWide - navCollapsed, 0);

  // Persists across reload.
  await page.reload();
  await openRoom(page, ROOM);
  await expect(page.locator('#workspace-nav')).toHaveClass(/collapsed/);
  await expect(await canvasWidth(page)).toBeCloseTo(narrow, 0);

  // Chevron expands again.
  await page.click('#btn-toggle-nav');
  await expect(page.locator('#workspace-nav')).not.toHaveClass(/collapsed/);
  expect(await canvasWidth(page)).toBeCloseTo(wide, 0);
  expect(viewport.width).toBeGreaterThanOrEqual(1024); // sanity: viewport sizes used
});

test('L-05 below 1100px the sidebar starts collapsed by default', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.addInitScript(() => localStorage.removeItem('linked-workspace.nav-collapsed'));
  await openRoom(page, ROOM);
  await expect(page.locator('#workspace-nav')).toHaveClass(/collapsed/);
  await expect(page.locator('#btn-toggle-nav')).toHaveAttribute('aria-expanded', 'false');
});

test('L-05 palette command toggles the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.setItem('linked-workspace.nav-collapsed', '0'));
  await openRoom(page, ROOM);
  await page.keyboard.press('Control+k');
  await page.fill('#palette-search', 'sidebar');
  await page.keyboard.press('Enter');
  await expect(page.locator('#palette-overlay')).toBeHidden();
  await expect(page.locator('#workspace-nav')).toHaveClass(/collapsed/);
});

test('B-07 collapsed rail is 48px (Figma frame 18) and the right dock is 360px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await page.evaluate(() => localStorage.setItem('linked-workspace.nav-collapsed', '0'));
  await page.reload();
  await openRoom(page, ROOM);
  await page.keyboard.press('Control+b');
  await expect(page.locator('#workspace-nav')).toHaveClass(/collapsed/);
  const navBox = await page.locator('#workspace-nav').boundingBox();
  expect(navBox!.width).toBe(48);
  // Dock width per Figma (--dock-width: 360px).
  await page.click('#btn-agent');
  const dock = page.locator('#right-dock');
  await expect(dock).toBeVisible();
  const dockBox = await dock.boundingBox();
  expect(dockBox!.width).toBe(360);
});
