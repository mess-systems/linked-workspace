// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P2 e2e: templates through the Ctrl+K palette, Models menu removed.
 *
 * AC-40 (TPL-1) Template list with a search field is fully visible at every viewport.
 * AC-41 (TPL-2) Typing part of a template name and Enter creates and opens the model.
 * AC-42 (TPL-3) Escape in the template step returns to the command list; Escape again closes.
 * AC-43 (TPL-4) One template on disk is listed exactly once.
 * AC-44 (TPL-5) Language switch updates template names without duplicates.
 * AC-45 (TPL-6) Template service unavailable shows a plain message; the palette stays usable.
 * AC-46 (TPL-7) The Models header has Refresh only; no three-dot button; no clipped text.
 *
 * Each test uses its own room so a failure never cascades.
 */
import { expect, test, type Page } from '@playwright/test';
import { apiContext, openRoom } from './helpers.js';
import { forEachViewport } from './viewports.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const ROOMS = {
  ac40: 'lw-chg-032-tpl-ac40',
  ac41: 'lw-chg-032-tpl-ac41',
  ac42: 'lw-chg-032-tpl-ac42',
  ac43: 'lw-chg-032-tpl-ac43',
  ac44: 'lw-chg-032-tpl-ac44',
  ac45: 'lw-chg-032-tpl-ac45',
  ac46: 'lw-chg-032-tpl-ac46',
} as const;

const SEED = {
  name: 'e2e',
  elements: [
    { id: 'analyst', type: 'BUSINESS_ACTOR', name: 'Analyst' },
    { id: 'api', type: 'APPLICATION_COMPONENT', name: 'API Gateway' },
    { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Catalog DB' },
  ],
  relations: [{ id: 'r1', type: 'ACCESS', source: 'analyst', target: 'api', label: 'HTTPS' }],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'analyst', x: 200, y: 300 },
        { elementId: 'api', x: 460, y: 300 },
        { elementId: 'db', x: 720, y: 300 },
      ],
      viewEdges: [{ relationId: 'r1' }],
    },
  ],
};

test.beforeAll(async () => {
  const ctx = await apiContext();
  for (const room of Object.values(ROOMS)) {
    const res = await ctx.post(`/api/models/${room}/save`, { data: { project: SEED } });
    expect(res.ok(), `seed save failed for ${room}: ${res.status()} ${await res.text()}`).toBe(true);
  }
  await ctx.dispose();
});

// e2e-browser-testing skill section 1: fail every test on uncaught page errors.
const pageErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  pageErrors.length = 0;
  page.on('pageerror', (err) => pageErrors.push(String(err)));
});
test.afterEach(async () => {
  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
});

/** Open the palette and switch to the templates step via the "New from template" command. */
async function openTemplatesStep(page: Page): Promise<void> {
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette-overlay')).toBeVisible();
  await page.fill('#palette-search', 'template');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-template-id]').first()).toBeVisible({ timeout: 10_000 });
}

forEachViewport(`[${CHANGE}/AC-40] template list with search field is fully visible`, async ({ viewport, page }) => {
  await openRoom(page, ROOMS.ac40);
  await openTemplatesStep(page);
  const search = await page.locator('#palette-search').boundingBox();
  const item = await page.locator('[data-testid="tpl-item-cloud-web-service"]').boundingBox();
  expect(search, 'search field must be laid out').not.toBeNull();
  expect(item, 'template row must be laid out').not.toBeNull();
  for (const box of [search!, item!]) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  }
});

test(`[${CHANGE}/AC-41] typing part of a template name and Enter creates and opens the model`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac41);
  await openTemplatesStep(page);
  await page.fill('#palette-search', 'Cloud web');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash.startsWith('#model/cloud-web-service-'), undefined, {
    timeout: 15_000,
  });
  await expect(page.locator('#diagram-pane:not(.hidden)')).toBeVisible({ timeout: 15_000 });
});

test(`[${CHANGE}/AC-42] Escape in the template step returns to commands; Escape again closes`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac42);
  await openTemplatesStep(page);
  await page.keyboard.press('Escape');
  // Back on the commands step: command rows are listed and the palette stays open.
  await expect(page.locator('#palette-overlay')).toBeVisible();
  await expect(page.locator('[data-command-id]').first()).toBeVisible();
  await expect(page.locator('[data-template-id]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#palette-overlay')).toBeHidden();
});

test(`[${CHANGE}/AC-43] one template on disk is listed exactly once`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac43);
  await openTemplatesStep(page);
  const rows = page.locator('[data-template-id]');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-template-id', 'cloud-web-service');
});

test(`[${CHANGE}/AC-44] language switch updates template names without duplicates`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac44);
  await openTemplatesStep(page);
  const nameEn = await page.locator('[data-template-id="cloud-web-service"] span').first().textContent();
  expect(nameEn).toBe('Cloud web service (template)');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.selectOption('select[data-lang-choice]', 'ru');
  await page.waitForTimeout(300);
  await openTemplatesStep(page);
  // One row only (no duplicates) and the name follows the new language.
  const rows = page.locator('[data-template-id]');
  await expect(rows).toHaveCount(1);
  const nameRu = await page.locator('[data-template-id="cloud-web-service"] span').first().textContent();
  expect(nameRu?.trim().length).toBeGreaterThan(0);
  expect(nameRu).not.toBe(nameEn);
});

test(`[${CHANGE}/AC-45] template service unavailable shows a plain message and the palette stays usable`, async ({ page }) => {
  await page.route('**/api/templates?*', (route) => route.abort());
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac45);
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette-overlay')).toBeVisible();
  await page.fill('#palette-search', 'template');
  await page.keyboard.press('Enter');
  await expect(page.locator('#palette-list')).toContainText('Templates unavailable', { timeout: 10_000 });
  // The palette stays usable: Escape returns to the command list.
  await page.keyboard.press('Escape');
  await expect(page.locator('#palette-overlay')).toBeVisible();
  await expect(page.locator('[data-command-id]').first()).toBeVisible();
});

test(`[${CHANGE}/AC-46] Models header has Refresh only, no three-dot button, no clipped text`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac46);
  await expect(page.locator('#btn-refresh-nav')).toBeVisible();
  const modelsHead = page.locator('.nav-section-head:has(h3[data-i18n="nav.models"])');
  await expect(modelsHead.locator('.nav-head-actions button')).toHaveCount(1);
  await expect(page.locator('#workspace-nav [data-icon="ellipsis"]')).toHaveCount(0);
  // No text is cut off at the sidebar edge: the Models label sits inside the nav box.
  const nav = await page.locator('#workspace-nav').boundingBox();
  const label = await modelsHead.locator('h3').boundingBox();
  expect(nav).not.toBeNull();
  expect(label).not.toBeNull();
  expect(label!.x).toBeGreaterThanOrEqual(nav!.x);
  expect(label!.x + label!.width).toBeLessThanOrEqual(nav!.x + nav!.width);
});
