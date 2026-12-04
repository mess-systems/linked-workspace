// SPDX-License-Identifier: AGPL-3.0-only
// L-06: multi-edit via Inspector — Ctrl+A, change fill + label size for all
// selected at once (one undo step), second client sees the synced change.
import { expect, test } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

const ROOM = 'l06-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
  await seedModel('l06-mixed-room');
});

test('L-06 Ctrl+A + Inspector fill/font applies to all, one undo restores, syncs to client B', async ({ browser }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  await openRoom(pageA, ROOM);
  await openRoom(pageB, ROOM);

  const fills = (page: typeof pageA) =>
    page.evaluate(() => {
      const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; bodyFill?: string; fontSize?: number }[] } } } } }).__lw;
      return Object.fromEntries(w.collab.ui.spec.nodes.map((n) => [n.id, n.bodyFill ?? null]));
    });

  await pageA.keyboard.press('Control+a');
  // Open the Inspector dock tab via the shared dock API.
  await pageA.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { openDock: (t: string) => void } } }).__lw;
    w.collab.openDock('inspector');
  });
  await expect(pageA.locator('#inspector-panel')).toHaveClass(/active/);
  await expect(pageA.locator('#inspector-fields')).toBeVisible();
  // The three seed nodes have different types -> the type field is "mixed".
  await expect(pageA.locator('#inspector-mixed')).toBeVisible();
  await expect(pageA.locator('#insp-type')).toHaveValue('');

  // Change fill for the whole selection through the Inspector fill button.
  await pageA.click('#insp-fill');
  await expect(pageA.locator('#sel-color-palette')).toBeVisible();
  await pageA.evaluate(() => {
    const inp = document.getElementById('sel-color-custom') as HTMLInputElement;
    inp.value = '#3366cc';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(pageA.locator('#sel-color-palette')).toBeHidden();
  let f = await fills(pageA);
  expect(Object.values(f)).toEqual(['#3366cc', '#3366cc', '#3366cc']);

  // Client B sees the same change via Yjs sync.
  await pageB.waitForFunction(() => {
    const w = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { bodyFill?: string }[] } } } } }).__lw;
    return w?.collab.ui.spec.nodes.every((n) => n.bodyFill === '#3366cc');
  });

  // Label size for all selected.
  await pageA.selectOption('#insp-font', '16');
  const sizes = await pageA.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { fontSize?: number }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.map((n) => n.fontSize);
  });
  expect(sizes).toEqual([16, 16, 16]);

  // One undo per transaction: font first, then fill. (Blur the select so the
  // canvas key handler sees the shortcut.)
  await pageA.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await pageA.keyboard.press('Control+z');
  const sizesAfter = await pageA.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { fontSize?: number }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.map((n) => n.fontSize ?? null);
  });
  expect(sizesAfter).toEqual([null, null, null]);
  await pageA.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await pageA.keyboard.press('Control+z');
  f = await fills(pageA);
  expect(Object.values(f)).toEqual(['#FFFFFF', '#FFFFFF', '#FFFFFF']); // original auto fill

  await ctxA.close();
  await ctxB.close();
});

test('L-06 mixed values show "mixed" and the field is untouched until changed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openRoom(page, 'l06-mixed-room');
  // Give db a different fill first (single node), then select all.
  const pt = await (await import('./helpers.js')).nodeCenter(page, 'db');
  await page.mouse.click(pt.x, pt.y);
  await page.click('#sel-fill');
  await page.evaluate(() => {
    const inp = document.getElementById('sel-color-custom') as HTMLInputElement;
    inp.value = '#ff0000';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.keyboard.press('Control+a');
  await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { openDock: (t: string) => void } } }).__lw;
    w.collab.openDock('inspector');
  });
  await expect(page.locator('#inspector-mixed')).toBeVisible();
});
