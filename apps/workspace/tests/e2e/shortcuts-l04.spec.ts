// SPDX-License-Identifier: AGPL-3.0-only
// L-04: Ctrl+A selects all nodes+edges of the active view without DOM text
// selection; Delete removes them in one undo step; help "?" is localized.
import { expect, test } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

const ROOM = 'l04-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test('L-04 Ctrl+A selects all view items, Delete clears, one Ctrl+Z restores', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  const count = () =>
    page.evaluate(() => {
      const ui = (window as unknown as { __lw: { collab: { ui: { selected: Set<string>; spec: { nodes: unknown[]; edges: unknown[] } } } } }).__lw.collab.ui;
      return { selectedCount: ui.selected.size, nodes: ui.spec.nodes, edges: ui.spec.edges };
    });

  await page.keyboard.press('Control+a');
  let ui = await count();
  expect(ui.selectedCount).toBe(5); // 3 nodes + 2 edges
  // No DOM text selection started.
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');

  await page.keyboard.press('Delete');
  ui = await count();
  expect(ui.nodes).toHaveLength(0);
  expect(ui.edges).toHaveLength(0);
  expect(ui.selectedCount).toBe(0);

  // One undo step restores everything.
  await page.keyboard.press('Control+z');
  ui = await count();
  expect(ui.nodes).toHaveLength(3);
  expect(ui.edges).toHaveLength(2);
});

test('L-04 help "?" is localized in RU and zh-CN', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.setItem('linked-workspace.lang', 'ru'));
  await openRoom(page, ROOM);
  await page.reload();
  await page.waitForFunction(
    () =>
      (window as unknown as { __lw?: unknown }).__lw !== undefined &&
      document.getElementById('collab-status')?.classList.contains('connected'),
    undefined,
    { timeout: 15_000 },
  );
  await page.keyboard.press('Shift+Slash'); // "?" regardless of layout
  const modal = page.locator('#shortcuts-modal');
  await expect(modal).toHaveClass(/open/);
  const body = await modal.locator('#shortcuts-body').textContent();
  expect(body).toContain('Выбрать всё');
  expect(body).toContain('Отменить свой шаг');
  expect(body).toContain('Палитра команд');
  expect(body).not.toContain('Undo own step');
  expect(body).not.toContain('Command palette');
  await page.keyboard.press('Escape');
  await expect(modal).not.toHaveClass(/open/);

  // zh-CN in a fresh page (the init script pins RU on this one).
  const pageZh = await page.context().newPage();
  await pageZh.setViewportSize({ width: 1280, height: 720 });
  await pageZh.addInitScript(() => localStorage.setItem('linked-workspace.lang', 'zh-CN'));
  await openRoom(pageZh, ROOM);
  await pageZh.keyboard.press('?');
  const modalZh = pageZh.locator('#shortcuts-modal');
  await expect(modalZh).toHaveClass(/open/);
  const bodyZh = await modalZh.locator('#shortcuts-body').textContent();
  expect(bodyZh).toContain('全选视图内容');
  expect(bodyZh).toContain('撤销上一步');
  expect(bodyZh).not.toContain('Undo own step');
});
