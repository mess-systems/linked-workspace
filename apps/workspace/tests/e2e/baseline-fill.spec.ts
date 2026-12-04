// SPDX-License-Identifier: AGPL-3.0-only
// A7: changing a node's fill in a model without time layers (active layer
// "base") must not raise "Time layer not found: base" — the patch lands on
// the baseline view node.
import { expect, test } from '@playwright/test';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

test.beforeAll(async () => {
  await seedModel();
});

test('A7 fill change with active layer base works without layers', async ({ page }) => {
  page.on('dialog', (d) => {
    throw new Error(`unexpected dialog: ${d.message()}`);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  const pt = await nodeCenter(page, 'api');
  await page.mouse.click(pt.x, pt.y);
  await expect(page.locator('#selection-toolbar')).toBeVisible();
  // Active time layer is base and the model has no layers.
  const tl = await page.evaluate(() => {
    const w = window as unknown as { __lw: { ydoc: unknown; collab: { ui: { activeTimeLayerId: string } } } };
    return w.__lw.collab.ui.activeTimeLayerId;
  });
  expect(tl).toBe('base');
  // Open the fill color palette and pick a custom color.
  await page.click('#sel-fill');
  await expect(page.locator('#sel-color-palette')).toBeVisible();
  await page.locator('#sel-color-custom').fill('#12AB34');
  // The baseline view node got the fill; no error dialog appeared.
  await page.waitForFunction(
    () => {
      const w = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { id: string; bodyFill?: string }[] } } } } }).__lw;
      return w?.collab.ui.spec.nodes.find((n) => n.id === 'api')?.bodyFill?.toLowerCase() === '#12ab34';
    },
    undefined,
    { timeout: 10_000 },
  );
});
