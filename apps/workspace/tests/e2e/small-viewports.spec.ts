// SPDX-License-Identifier: AGPL-3.0-only
// L-11: on every supported viewport (1280x720, 1024x640, 1280x557) each
// popup/menu/dialog/dock must stay inside the window (or scroll internally
// with its action buttons visible), and the page must not scroll
// horizontally. Screenshots go to tests/e2e/artifacts (gitignored).
import { expect, test, type Page } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

test.beforeAll(async () => {
  await seedModel();
});

type Viewport = { name: string; width: number; height: number };

/**
 * Assert the element is reachable: either fully inside the viewport, or it
 * (or an ancestor) scrolls internally. Action buttons, if listed, must be
 * visible inside the viewport. Page must never scroll horizontally.
 */
async function assertInside(
  page: Page,
  selector: string,
  viewport: Viewport,
  actionButtons: string[] = [],
): Promise<void> {
  const loc = page.locator(selector);
  await expect(loc, selector).toBeVisible();
  const info = await page.evaluate(
    ([sel]) => {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      // Does the element or an ancestor scroll internally?
      let scrolls = false;
      let node: HTMLElement | null = el;
      while (node) {
        const st = getComputedStyle(node);
        if (/(auto|scroll)/.test(st.overflowY) && node.scrollHeight > node.clientHeight + 1) scrolls = true;
        node = node.parentElement;
      }
      return {
        x: r.x,
        y: r.y,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        scrolls,
        scrollWidth: document.scrollingElement?.scrollWidth ?? 0,
        innerWidth: window.innerWidth,
      };
    },
    [selector],
  );
  expect(info, `${selector} present`).not.toBeNull();
  const fits =
    info!.x >= -1 && info!.y >= -1 && info!.right <= viewport.width + 1 && info!.bottom <= viewport.height + 1;
  expect(
    fits || info!.scrolls,
    `${selector} @ ${viewport.name}: box (${info!.x},${info!.y})-(${info!.right},${info!.bottom}) not inside ${viewport.width}x${viewport.height} and not internally scrollable`,
  ).toBe(true);
  expect(info!.scrollWidth, 'no horizontal page scroll').toBeLessThanOrEqual(info!.innerWidth);
  for (const btnSel of actionButtons) {
    const btn = page.locator(btnSel);
    await expect(btn, `${btnSel} visible`).toBeVisible();
    const bb = await btn.boundingBox();
    expect(bb, `${btnSel} box`).not.toBeNull();
    expect(bb!.y + bb!.height, `${btnSel} inside viewport bottom`).toBeLessThanOrEqual(viewport.height + 1);
    expect(bb!.y, `${btnSel} inside viewport top`).toBeGreaterThanOrEqual(-1);
  }
}


/** DOM click — Playwright's actionability wait hangs on stacked dropdowns. */
async function clickEl(page: Page, sel: string): Promise<void> {
  await page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.click(), sel);
}
/** Close any open dropdown via the global document click handler. */
async function closeMenus(page: Page): Promise<void> {
  await page.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

async function closeTop(page: Page, selector: string): Promise<void> {
  await page.keyboard.press('Escape');
  await page.mouse.click(8, 8).catch(() => {});
  await expect(page.locator(selector)).toBeHidden({ timeout: 3000 }).catch(() => {});
}

forEachViewport('L-11 view ⋯ menu, export menu, theme menu, models menu inside window', async ({ viewport, page }) => {
  await openRoom(page);
  // Below 1100px the sidebar starts collapsed (L-05) — expand it so the
  // Models menu button exists on screen.
  if (viewport.width < 1100) {
    const collapsed = await page.evaluate(() => document.getElementById('workspace-nav')?.classList.contains('collapsed'));
    if (collapsed) await clickEl(page, '#btn-toggle-nav');
  }
  for (const [btn, menu] of [
    ['#btn-view-menu', '#view-menu'],
    ['#btn-export-menu', '#export-menu'],
    ['#btn-theme-menu', '#theme-menu'],
    ['#btn-models-menu', '#models-menu'],
  ] as const) {
    await clickEl(page, btn);
    await assertInside(page, menu, viewport);
    await closeMenus(page);
  }
});

forEachViewport('L-11 node type dropdown (41 types), layer and display menus inside window', async ({ viewport, page }) => {
  await openRoom(page);
  await clickEl(page, '#btn-add-node');
  await assertInside(page, '#node-type-dropdown', viewport);
  await closeMenus(page);
  await clickEl(page, '#btn-layer-menu');
  await assertInside(page, '#layer-menu', viewport);
  await closeMenus(page);
  await clickEl(page, '#btn-display-menu');
  await assertInside(page, '#display-menu', viewport);
  await closeMenus(page);
});

forEachViewport('L-11 context menu, color palette, selection toolbar inside window', async ({ viewport, page }) => {
  await openRoom(page);
  const pt = await nodeCenter(page, 'api');
  await page.mouse.click(pt.x, pt.y);
  await expect(page.locator('#selection-toolbar')).toBeVisible();
  await assertInside(page, '#selection-toolbar', viewport);
  await page.evaluate(([x, y]) => {
    const c = document.getElementById('canvas')!;
    c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
  }, [pt.x, pt.y]);
  await assertInside(page, '#context-menu', viewport);
  await closeMenus(page); // trusted Escape after canvas events is flaky in headless
  // Color palette via the selection toolbar fill button.
  const fillBtn = page.locator('#sel-fill');
  if (await fillBtn.count()) {
    await clickEl(page, '#sel-fill');
    await assertInside(page, '#sel-color-palette', viewport);
    await closeMenus(page);
  }
});

forEachViewport('L-11 Ctrl+K palette, help, confirm dialog, settings, history inside window', async ({ viewport, page }) => {
  await openRoom(page);
  await page.keyboard.press('Control+k');
  await assertInside(page, '#command-palette', viewport);
  await page.keyboard.press('Escape');

  await clickEl(page, '#btn-help');
  await assertInside(page, '#shortcuts-modal .modal', viewport, ['#shortcuts-close']);
  await clickEl(page, '#shortcuts-close');

  // Confirm dialog (Clear view).
  await clickEl(page, '#btn-view-menu');
  await clickEl(page, '#btn-clear');
  await assertInside(page, '#confirm-modal .modal', viewport, ['#confirm-modal-confirm', '#confirm-modal-cancel']);
  await clickEl(page, '#confirm-modal-cancel');

  await clickEl(page, '#btn-settings');
  await assertInside(page, '#settings-modal .modal', viewport, ['#settings-modal-close']);
  await clickEl(page, '#settings-modal-close');

  await clickEl(page, '#btn-view-menu');
  await clickEl(page, '#btn-history');
  // B-09: history is a dock tab now.
  await assertInside(page, '#right-dock', viewport, ['#dock-close']);
  await expect(page.locator('#history-panel')).toBeVisible();
  await clickEl(page, '#dock-close');
});

forEachViewport('L-11 right dock, draft banner, toast, statusbar inside window', async ({ viewport, page }) => {
  await openRoom(page);
  await clickEl(page, '#btn-agent');
  await assertInside(page, '#right-dock', viewport, ['#dock-close']);
  await clickEl(page, '#btn-library');
  await assertInside(page, '#right-dock', viewport, ['#dock-close']);
  await clickEl(page, '#dock-close');
  await assertInside(page, '#statusbar', viewport);
  // Toast: an invalid .archjson import raises an error toast (L-02).
  await page.setInputFiles('#import-file', {
    name: 'broken.archjson',
    mimeType: 'application/json',
    buffer: Buffer.from('{"name":1}'),
  });
  const toast = page.locator('#toast-region .toast').first();
  await expect(toast).toBeVisible({ timeout: 5000 });
  await assertInside(page, '#toast-region', viewport);
});
