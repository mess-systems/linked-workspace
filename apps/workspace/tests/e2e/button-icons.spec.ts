// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-018-button-icons (LW-FR-EDT-002, LW-UI-023): Playwright e2e for the
 * top bar icons. AC-1 icons present after load and after a language switch,
 * AC-2 accessible names unchanged and icons aria-hidden, AC-4 top bar fits
 * at 1024x640 in en/ru/zh-CN.
 */
import { expect, test } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

const CHANGE = 'lw-chg-018-button-icons';

test.beforeAll(async () => {
  await seedModel('lw-chg-018-room');
});

test(`[${CHANGE}/AC-1] top bar icons present after load: save, import, export (download+chevron), agent`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, 'lw-chg-018-room');
  await expect(page.locator('#btn-save svg.lw-icon')).toBeVisible();
  await expect(page.locator('#btn-import svg.lw-icon')).toBeVisible();
  await expect(page.locator('#btn-export-menu svg.lw-icon').first()).toBeVisible();
  // Export has two icons: download + chevron.
  await expect(page.locator('#btn-export-menu svg.lw-icon')).toHaveCount(2);
  await expect(page.locator('#btn-agent svg.lw-icon')).toBeVisible();
});

test(`[${CHANGE}/AC-1] icons survive a language switch to Russian`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, 'lw-chg-018-room');
  // Switch language via localStorage + reload (the in-app switch re-renders labels).
  await page.evaluate(() => localStorage.setItem('linked-workspace.lang', 'ru'));
  await page.reload();
  await page.waitForSelector('#btn-save');
  await expect(page.locator('#btn-import svg.lw-icon')).toBeVisible();
  await expect(page.locator('#btn-export-menu svg.lw-icon').first()).toBeVisible();
  await expect(page.locator('#btn-agent svg.lw-icon')).toBeVisible();
});

test(`[${CHANGE}/AC-2] icons are aria-hidden and button accessible names unchanged`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, 'lw-chg-018-room');
  const icons = page.locator('#topbar svg.lw-icon');
  const count = await icons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(icons.nth(i)).toHaveAttribute('aria-hidden', 'true');
  }
  // Accessible names come from aria-label/title, not the icon.
  await expect(page.locator('#btn-save')).toHaveAttribute('title', /Save|Сохранить/);
});

test(`[${CHANGE}/AC-4] top bar fits at 1024x640 in English, Russian and Chinese`, async ({ page }) => {
  for (const lang of ['en', 'ru', 'zh-CN']) {
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.evaluate((l) => localStorage.setItem('linked-workspace.lang', l), lang);
    await openRoom(page, 'lw-chg-018-room');
    await page.waitForSelector('#btn-save');
    // Every top bar button is inside the window width.
    const buttons = page.locator('#topbar button');
    const n = await buttons.count();
    for (let i = 0; i < n; i++) {
      const box = await buttons.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x + box!.width).toBeLessThanOrEqual(1024);
    }
  }
});
