// SPDX-License-Identifier: AGPL-3.0-only
// L-02: native dialogs are gone — save errors surface as app toasts, Promote
// uses the app confirm dialog (Esc cancels, Enter confirms). openRoom() fails
// the test if any native dialog appears.
import { expect, test } from '@playwright/test';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

const ROOM = 'l02-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test('L-02 save failure shows an error toast, no native dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route('**/api/models/*/save', (route) => route.abort());
  await openRoom(page, ROOM);
  await page.click('#btn-save');
  const toast = page.locator('#toast-region .toast-error');
  await expect(toast).toBeVisible({ timeout: 10_000 });
  // Errors persist (no auto-close): still there after 6s.
  await page.waitForTimeout(6000);
  await expect(toast).toBeVisible();
  await page.unroute('**/api/models/*/save');
});

test('L-02 Promote asks via app dialog: Esc cancels, Enter confirms', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  // Group api+db with a marquee, then select the grouping frame.
  const a = await nodeCenter(page, 'api');
  const b = await nodeCenter(page, 'db');
  await page.mouse.move(Math.min(a.x, b.x) - 30, Math.min(a.y, b.y) - 30);
  await page.mouse.down();
  await page.mouse.move(Math.max(a.x, b.x) + 30, Math.max(a.y, b.y) + 30, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#btn-create-group')).toBeEnabled();
  await page.keyboard.press('Control+g');
  const groupId = await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; type: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.type === 'GROUPING')?.id ?? null;
  });
  // Click the frame's top-left corner area (its center overlaps member nodes,
  // and hit-testing prefers the topmost member).
  // Click frame edge points until the frame itself is selected (its center
  // overlaps member nodes and hit-testing prefers the topmost member).
  const points = await page.evaluate((gid) => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; x: number; y: number; width?: number; height?: number }[] }; scale: number; offsetX: number; offsetY: number } } } }).__lw;
    const canvas = document.getElementById('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const n = w.collab.ui.spec.nodes.find((x) => x.id === gid)!;
    const { scale, offsetX, offsetY } = w.collab.ui;
    const toScreen = (wx: number, wy: number) => ({
      x: rect.left + ((offsetX + wx * scale) * rect.width) / canvas.width,
      y: rect.top + ((offsetY + wy * scale) * rect.height) / canvas.height,
    });
    const wpx = n.width ?? 180;
    const hpx = n.height ?? 57;
    return [
      toScreen(n.x + 8, n.y + 4),
      toScreen(n.x + wpx / 2, n.y + 4),
      toScreen(n.x + wpx - 8, n.y + 4),
      toScreen(n.x + 4, n.y + hpx / 2),
    ];
  }, groupId);
  const isSelected = () =>
    page.evaluate(
      (gid) => {
        const w = (window as unknown as { __lw: { collab: { ui: { selected: Set<string>; spec: { nodes: { id: string; type: string }[] } } } } }).__lw;
        return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has(gid as string);
      },
      groupId,
    );
  for (const pt of points) {
    await page.mouse.click(pt.x, pt.y);
    if (await isSelected()) break;
  }
  await page.waitForFunction(
    (gid) => {
      const w = (window as unknown as { __lw: { collab: { ui: { selected: Set<string>; spec: { nodes: { id: string; type: string }[] } } } } }).__lw;
      return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has(gid as string) &&
        w.collab.ui.spec.nodes.find((n) => n.id === gid)?.type === 'GROUPING';
    },
    groupId,
    { timeout: 10_000 },
  );
  await expect(page.locator('#btn-promote-grouping')).toBeEnabled();

  const modal = page.locator('#confirm-modal');
  // Esc cancels: dialog closes, no GROUPING change.
  await page.click('#btn-promote-grouping');
  await expect(modal).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await expect(modal).not.toHaveClass(/open/);
  const groupsAfterEsc = await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { type: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.filter((n) => n.type === 'GROUPING').length;
  });
  expect(groupsAfterEsc).toBe(1);

  // Enter confirms: the grouping is promoted (frame disappears from the view).
  await page.click('#btn-promote-grouping');
  await expect(modal).toHaveClass(/open/);
  await page.keyboard.press('Enter');
  await expect(modal).not.toHaveClass(/open/);
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { type: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.filter((n) => n.type === 'GROUPING').length === 0;
  });
});
