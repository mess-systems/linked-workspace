// SPDX-License-Identifier: AGPL-3.0-only
// Item B-01: wiki tokens inside code spans/blocks on wiki pages stay literal
// text (no wiki-link, no diagram-embed button); links outside code still work.
import { expect, test } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

const ROOM = 'b01-room';
const TEST_PAGE = 'b01-link-test';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test.afterAll(async ({ request }) => {
  await request.delete(`/api/pages/${TEST_PAGE}`);
});

test('B-01: code spans on the Welcome page keep [[...]] as literal text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await page.evaluate(() => {
    location.hash = '#page/index';
  });
  const preview = page.locator('#page-preview');
  await expect(preview.locator('code').first()).toBeVisible({ timeout: 10_000 });

  const codes = await preview.locator('code').all();
  expect(codes.length).toBeGreaterThanOrEqual(3);
  for (const code of codes) {
    const text = (await code.textContent()) ?? '';
    expect(text).toMatch(/\[\[|!\[\[/);
    // No interactive element inside a code span: no link, no embed button.
    expect(await code.locator('a[data-wiki-link], .wiki-embed-open, button').count()).toBe(0);
  }
  // The tokens are present verbatim in the rendered DOM.
  const html = await preview.innerHTML();
  expect(html).toContain('[[Page Name]]');
  expect(html).toContain('![[model-id:view-id]]');
  expect(html).toContain('[[el:element-id]]');
  // And nowhere in the preview did a code token become a link.
  expect(await preview.locator('code a[data-wiki-link]').count()).toBe(0);
});

test('B-01: wiki links outside code still navigate', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await request.put(`/api/pages/${TEST_PAGE}`, {
    data: { markdown: 'Go to [[index]] please. In code `[[index]]` stays text.' },
  });
  await page.evaluate((slug) => {
    location.hash = `#page/${slug}`;
  }, TEST_PAGE);
  const preview = page.locator('#page-preview');
  const link = preview.locator('a[data-wiki-link="#page/index"]');
  await expect(link).toBeVisible({ timeout: 10_000 });
  // The code span on the same page is not a link.
  expect(await preview.locator('code a').count()).toBe(0);
  await link.click();
  await expect(page).toHaveURL(/#page\/index$/);
  await expect(preview.locator('code').first()).toBeVisible();
});
