// SPDX-License-Identifier: AGPL-3.0-only
// A6: the top bar uses one type scale — every visible label computes to
// 13px / 400 / IBM Plex Sans (no mixed sizes, no double space in view label).
import { expect, test } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

test.beforeAll(async () => {
  await seedModel();
});

test('A6 topbar labels share one font size/weight/family', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRoom(page);
  const selectors = [
    '#topbar .product-name',
    '#topbar .ws-name',
    '#topbar .crumb-sep',
    '#topbar #project-badge',
    '#view-select',
    '#btn-save',
    '#btn-import',
    '#btn-export-menu',
    '#btn-agent',
    '#btn-palette',
    '#btn-theme-menu',
    '#btn-help',
  ];
  for (const sel of selectors) {
    const info = await page.locator(sel).first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return { size: cs.fontSize, weight: cs.fontWeight, family: cs.fontFamily };
    });
    expect(info.size, `${sel} font-size`).toBe('13px');
    expect(info.weight, `${sel} font-weight`).toBe('400');
    expect(info.family, `${sel} font-family`).toContain('IBM Plex Sans');
  }
  // View crumb label has exactly one space before the id (A2/A6).
  const opt = await page.locator('#view-select option').first().textContent();
  expect(opt).toBe('Default View (default)');
});

for (const size of [
  { width: 1280, height: 720 },
  { width: 1024, height: 640 },
] as const) {
  test(`top bar fits the window at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openRoom(page);
    const fit = await page.evaluate(() => {
      const bar = document.getElementById('topbar')!;
      const last = document.getElementById('btn-help')!.getBoundingClientRect();
      return { scroll: bar.scrollWidth, client: bar.clientWidth, right: last.right, width: window.innerWidth };
    });
    expect(fit.scroll).toBeLessThanOrEqual(fit.client);
    expect(fit.right).toBeLessThanOrEqual(fit.width);
  });
}
