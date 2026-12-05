// SPDX-License-Identifier: AGPL-3.0-only
// C-04: dark theme audit of the new surfaces. Switch to Dark via the top-bar
// theme menu, then open the settings modal, the Agent dock, a dropdown menu,
// and trigger an error toast; assert data-theme="dark" and every surface is
// visible with a dark (token) background. Two viewports.
import { expect, test, type Page } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

const ROOM = 'c04-dark-room';
const SIZES = [
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1024x640', width: 1024, height: 640 },
] as const;

test.beforeAll(async () => {
  await seedModel(ROOM);
});

async function isDarkBackground(page: Page, selector: string): Promise<boolean> {
  const rgb = await page.locator(selector).evaluate((el) => {
    let node: Element | null = el;
    while (node) {
      const bg = getComputedStyle(node).backgroundColor;
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m && Number(m[1]) + Number(m[2]) + Number(m[3]) > 60) {
        return [Number(m[1]), Number(m[2]), Number(m[3])] as const;
      }
      node = node.parentElement;
    }
    return null;
  });
  expect(rgb).not.toBeNull();
  const [r, g, b] = rgb as unknown as readonly [number, number, number];
  return r < 100 && g < 100 && b < 100;
}

for (const size of SIZES) {
  test(`C-04 dark theme surfaces visible @ ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openRoom(page, ROOM);

    // Switch to Dark through the real top-bar menu.
    await page.click('#btn-theme-menu');
    await page.click('#theme-menu [data-theme-choice="dark"]');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('#theme-menu')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('linked-workspace.theme'))).toBe('dark');
    expect(await isDarkBackground(page, 'body')).toBe(true);

    // Settings modal (new surface from batch L/B).
    await page.click('#btn-settings');
    await expect(page.locator('#settings-modal')).toBeVisible();
    expect(await isDarkBackground(page, '#settings-modal')).toBe(true);
    await page.click('#settings-modal-close');
    await expect(page.locator('#settings-modal')).toBeHidden();

    // Agent dock (right dock, tab Agent).
    await page.click('#btn-agent');
    await expect(page.locator('#right-dock')).toBeVisible();
    await expect(page.locator('#agent-panel')).toBeVisible();
    expect(await isDarkBackground(page, '#right-dock')).toBe(true);
    await page.click('#dock-close');
    await expect(page.locator('#right-dock')).toBeHidden();

    // A dropdown menu (view ⋯ menu, new chrome).
    await page.click('#btn-view-menu');
    await expect(page.locator('#view-menu')).toBeVisible();
    expect(await isDarkBackground(page, '#view-menu')).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#view-menu')).toBeHidden();

    // An error toast on a failed save.
    await page.route('**/api/models/*/save', (route) => route.abort());
    await page.click('#btn-save');
    const toast = page.locator('#toast-region .toast-error');
    await expect(toast).toBeVisible({ timeout: 10_000 });
    expect(await isDarkBackground(page, '#toast-region .toast-error')).toBe(true);
    await page.unroute('**/api/models/*/save');
  });
}
