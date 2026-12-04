// SPDX-License-Identifier: AGPL-3.0-only
// L-03: clear-view dialog and Save button are localized (RU / zh-CN), the
// dialog runs through confirmDialog, Esc closes without clearing, confirm
// clears the active view.
import { expect, test } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

test.beforeAll(async () => {
  await seedModel('l03-room-ru');
  await seedModel('l03-room-zh');
});

const CASES = [
  {
    lang: 'ru',
    room: 'l03-room-ru',
    title: 'Очистить текущий вид?',
    body: 'С холста будут убраны все элементы и связи этого вида, у всех участников комнаты. Элементы и связи в модели и другие виды останутся.',
    confirm: 'Очистить вид',
    cancel: 'Отмена',
    save: 'Сохранено',
    saveTitle: 'Сохранить модель на диск (Ctrl+S)',
  },
  {
    lang: 'zh-CN',
    room: 'l03-room-zh',
    title: '清空当前视图？',
    body: '将移除此视图中的所有元素和连线，房间内所有人可见。模型本身和其他视图不受影响。',
    confirm: '清空视图',
    cancel: '取消',
    save: '已保存',
    saveTitle: '将模型保存到磁盘 (Ctrl+S)',
  },
] as const;

for (const c of CASES) {
  test(`L-03 clear-view dialog + Save button in ${c.lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openRoom(page, c.room);
    // Switch language in-app (no reload — avoids the WS reconnect race).
    await page.selectOption('select[data-lang-choice]', c.lang);
    await page.waitForFunction(
      (lang) => document.documentElement.lang === lang,
      c.lang,
      { timeout: 10_000 },
    );

    // Save button is localized (label + title).
    await expect(page.locator('#save-label')).toHaveText(c.save);
    await expect(page.locator('#btn-save')).toHaveAttribute('title', c.saveTitle);

    // Open the view "⋯" menu -> Clear -> app dialog with localized texts.
    await page.click('#btn-view-menu');
    await page.click('#btn-clear');
    const modal = page.locator('#confirm-modal');
    await expect(modal).toHaveClass(/open/);
    await expect(page.locator('#confirm-modal-title')).toHaveText(c.title);
    await expect(page.locator('#confirm-modal-body')).toHaveText(c.body);
    await expect(page.locator('#confirm-modal-confirm')).toHaveText(c.confirm);
    await expect(page.locator('#confirm-modal-cancel')).toHaveText(c.cancel);
    // No Latin letters in the dialog except brand/keys (none here).
    const dialogText = await modal.textContent();
    expect(dialogText!.replace(/Ctrl\+S/g, '')).not.toMatch(/[A-Za-z]{3,}/);

    // Esc closes without clearing.
    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/open/);
    const nodesBefore = await page.evaluate(
      () => (window as unknown as { __lw: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw.collab.ui.spec.nodes.length,
    );
    expect(nodesBefore).toBe(3);

    // Confirm clears the active view.
    await page.click('#btn-view-menu');
    await page.click('#btn-clear');
    await expect(modal).toHaveClass(/open/);
    await page.click('#confirm-modal-confirm');
    await expect(modal).not.toHaveClass(/open/);
    await page.waitForFunction(
      () => (window as unknown as { __lw: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw.collab.ui.spec.nodes.length === 0,
      undefined,
      { timeout: 10_000 },
    );
  });
}
