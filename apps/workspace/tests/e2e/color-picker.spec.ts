// SPDX-License-Identifier: AGPL-3.0-only
// A8: color picker — live preview on input (no Yjs write), single-transaction
// apply on change (one undo step), Enter applies+closes, Escape cancels,
// swatch click applies, no duplicate swatch chip in the selection panel.
import { expect, test } from '@playwright/test';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

const ROOM = 'a8-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

type Spec = { nodes: { id: string; bodyFill?: string; strokeColor?: string }[] };
type Hook = { __lw: { collab: { ui: { spec: Spec } } } };

async function selectApi(page: import('@playwright/test').Page): Promise<void> {
  const pt = await nodeCenter(page, 'api');
  await page.mouse.click(pt.x, pt.y);
  await expect(page.locator('#selection-toolbar')).toBeVisible();
}

async function bodyFill(page: import('@playwright/test').Page): Promise<string | undefined> {
  return page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.id === 'api')?.bodyFill;
  });
}

test('A8 live preview on input, apply on change is one undo step, Enter/Escape', async ({ page }) => {
  page.on('dialog', (d) => {
    throw new Error(`unexpected dialog: ${d.message()}`);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await selectApi(page);
  expect(await bodyFill(page)).toBe('#FFFFFF'); // auto fill from aspect

  // No duplicate swatch chip left in the selection panel (A8).
  await expect(page.locator('#sel-fill-swatch')).toHaveCount(0);
  await expect(page.locator('#sel-stroke-swatch')).toHaveCount(0);

  await page.click('#sel-fill');
  const pal = page.locator('#sel-color-palette');
  await expect(pal).toBeVisible();
  // Preset swatches come from theme tokens.
  await expect(pal.locator('.swatch-btn').first()).toHaveCSS('background-color', 'rgb(138, 90, 18)'); // --ms-amber-700

  // input event -> live preview on the node, palette stays open.
  await page.evaluate(() => {
    const inp = document.getElementById('sel-color-custom') as HTMLInputElement;
    inp.value = '#12ab34';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => bodyFill(page)).toBe('#12ab34');
  await expect(pal).toBeVisible(); // not closed by preview

  // change event -> applied to the model (one Yjs transaction) and closed.
  await page.evaluate(() => {
    const inp = document.getElementById('sel-color-custom') as HTMLInputElement;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(pal).toBeHidden();
  expect(await bodyFill(page)).toBe('#12ab34');

  // Ctrl+Z undoes exactly this one step.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+z');
  await expect.poll(() => bodyFill(page)).toBe('#FFFFFF'); // undone back to the original

  // Enter applies and closes.
  await page.click('#sel-fill');
  await expect(pal).toBeVisible();
  await page.evaluate(() => {
    const inp = document.getElementById('sel-color-custom') as HTMLInputElement;
    inp.value = '#aa0000';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Enter');
  await expect(pal).toBeHidden();
  expect(await bodyFill(page)).toBe('#aa0000');

  // Escape cancels an unfinished pick: preview reverted, palette closed.
  await page.click('#sel-fill');
  await expect(pal).toBeVisible();
  await page.evaluate(() => {
    const inp = document.getElementById('sel-color-custom') as HTMLInputElement;
    inp.value = '#00bbff';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => bodyFill(page)).toBe('#00bbff');
  await page.keyboard.press('Escape');
  await expect(pal).toBeHidden();
  await expect.poll(() => bodyFill(page)).toBe('#aa0000'); // back to the applied value
});

test('A8 swatch click applies the color and closes the palette', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await selectApi(page);
  await page.click('#sel-stroke');
  const pal = page.locator('#sel-color-palette');
  await expect(pal).toBeVisible();
  // --ms-signal-500 = #E5482D is the 5th preset.
  await pal.locator('.swatch-btn').nth(4).click();
  await expect(pal).toBeHidden();
  const stroke = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.id === 'api')?.strokeColor;
  });
  expect(stroke?.toLowerCase()).toBe('#e5482d');
});
