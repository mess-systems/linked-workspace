// SPDX-License-Identifier: AGPL-3.0-only
import { expect } from '@playwright/test';
import { apiContext, openRoom, SEED_PROJECT } from './helpers.js';
import { forEachViewport } from './viewports.js';

forEachViewport('[lw-chg-035-archimate4-grouping-requirements/AC-14] search and jump across three views', async ({ page, viewport }) => {
  const room = 'graph-' + viewport.name;
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const project = structuredClone(SEED_PROJECT);
  for (const v of project.views.slice(1)) v.viewNodes.push({ elementId: 'api', x: 0, y: 0 });
  const ctx = await apiContext();
  try {
    const res = await ctx.post('/api/models/' + room + '/save', { data: { project } });
    expect(res.ok()).toBe(true);
  } finally { await ctx.dispose(); }
  await openRoom(page, room);
  await page.keyboard.press('Control+f');
  await page.getByTestId('graph-search').fill('API Gateway');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-testid^="jump-"]')).toHaveCount(3);
  await page.getByTestId('jump-data-flow').click();
  await expect(page).toHaveURL(/data-flow$/);
  await page.getByTestId('graph-neighborhood').click();
  await expect(page.getByTestId('graph-canvas')).toBeVisible();
  await expect(page.locator('.graph-output li')).toHaveCount(2);
  await page.getByTestId('filter-ACCESS').uncheck();
  await expect(page.locator('.graph-output li')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByTestId('graph-impact').click();
  await expect(page.locator('.graph-output')).toContainText('Catalog DB');
  await page.screenshot({ path: 'apps/workspace/tests/e2e/artifacts/impact-' + viewport.name + '.png' });
  await page.getByTestId('graph-close').click();
  expect(errors).toEqual([]);
});
