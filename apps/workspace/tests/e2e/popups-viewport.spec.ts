// SPDX-License-Identifier: AGPL-3.0-only
// A1: edit/connect/edge popups must stay fully inside the window viewport at
// every supported size, with the action row (Save) clickable and no page scroll.
import { expect, test, type Page } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

test.beforeAll(async () => {
  await seedModel();
});

type Hook = {
  __lw: {
    collab: {
      ui: {
        editingNodeId: string | null;
        mode: string;
        spec: {
          nodes: { id: string; title: string }[];
          edges: { id: string; label?: string }[];
        };
      };
      openEditPopup: (node: unknown, x: number, y: number) => void;
      openEdgePopup: (edge: unknown, x: number, y: number) => void;
      openConnectPopup: (x: number, y: number) => void;
    };
  };
};

async function assertPopupInside(page: Page, selector: string, viewport: { width: number; height: number }): Promise<void> {
  const pop = page.locator(selector);
  await expect(pop).toBeVisible();
  const box = await pop.boundingBox();
  expect(box, `${selector} box`).not.toBeNull();
  expect(box!.x, `${selector} left`).toBeGreaterThanOrEqual(0);
  expect(box!.y, `${selector} top`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${selector} right`).toBeLessThanOrEqual(viewport.width);
  expect(box!.y + box!.height, `${selector} bottom`).toBeLessThanOrEqual(viewport.height);
  // No page-level scroll needed to reach the popup.
  const scroll = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    sh: document.documentElement.scrollHeight,
    ih: window.innerHeight,
  }));
  expect(scroll.sw).toBeLessThanOrEqual(scroll.iw);
  expect(scroll.sh).toBeLessThanOrEqual(scroll.ih);
}

forEachViewport('A1 edit popup clamped inside viewport from bottom-right corner', async ({ viewport, page }) => {
  await openRoom(page);
  // Open the popup at the very bottom-right corner of the window: without
  // clamping it would overflow; with clamping it must fit entirely.
  await page.evaluate(
    ([vw, vh]) => {
      const w = (window as unknown as Hook).__lw;
      const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
      w.collab.ui.editingNodeId = node.id;
      w.collab.openEditPopup(node, vw - 4, vh - 4);
    },
    [viewport.width, viewport.height],
  );
  await assertPopupInside(page, '#edit-popup', viewport);
  const save = page.locator('#edit-save');
  await expect(save).toBeVisible();
  await save.click();
  await expect(page.locator('#edit-popup')).toBeHidden();
});

forEachViewport('A1 edge popup clamped inside viewport from bottom-right corner', async ({ viewport, page }) => {
  await openRoom(page);
  await page.evaluate(
    ([vw, vh]) => {
      const w = (window as unknown as Hook).__lw;
      const edge = w.collab.ui.spec.edges[0];
      w.collab.openEdgePopup(edge, vw - 4, vh - 4);
    },
    [viewport.width, viewport.height],
  );
  await assertPopupInside(page, '#edge-popup', viewport);
  await page.locator('#edge-cancel').click();
  await expect(page.locator('#edge-popup')).toBeHidden();
});

forEachViewport('A1 connect popup clamped inside viewport from bottom-right corner', async ({ viewport, page }) => {
  await openRoom(page);
  await page.evaluate(
    ([vw, vh]) => {
      const w = (window as unknown as Hook).__lw;
      w.collab.openConnectPopup(vw - 4, vh - 4);
    },
    [viewport.width, viewport.height],
  );
  await assertPopupInside(page, '#connect-popup', viewport);
  await page.locator('#connect-cancel').click();
  await expect(page.locator('#connect-popup')).toBeHidden();
});

test('A1 edit popup opens on canvas double-click @ 1280x720', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  const pt = await nodeCenter(page, 'db');
  await page.mouse.dblclick(pt.x, pt.y);
  await expect(page.locator('#edit-popup')).toBeVisible();
  const box = await page.locator('#edit-popup').boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(1280);
  expect(box!.y + box!.height).toBeLessThanOrEqual(720);
});

test('A5 Escape closes an open popup and returns focus to the canvas', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
    w.collab.ui.editingNodeId = node.id;
    w.collab.openEditPopup(node, 300, 200);
  });
  const pop = page.locator('#edit-popup');
  await expect(pop).toBeVisible();
  // Focus starts inside the popup (first field).
  await expect(page.locator('#edit-title')).toBeFocused();
  // Escape closes even while focus is in a field.
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  const focused = await page.evaluate(() => (document.activeElement?.id || document.activeElement?.tagName));
  expect(['canvas', 'BODY']).toContain(focused);
});

forEachViewport('B-02 dirty edit popup: Escape asks, Cancel keeps input, Confirm discards', async ({ page }) => {
  await openRoom(page);
  await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
    w.collab.ui.editingNodeId = node.id;
    w.collab.openEditPopup(node, 300, 200);
  });
  const pop = page.locator('#edit-popup');
  const dialog = page.locator('#confirm-modal');
  await expect(pop).toBeVisible();
  const titleBefore = await page.evaluate(
    () => (window as unknown as Hook).__lw.collab.ui.spec.nodes.find((n) => n.id === 'api')!.title,
  );
  await page.fill('#edit-title', 'Renamed by test');
  // Escape on a dirty form opens the confirm dialog instead of closing.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveClass(/open/);
  await expect(pop).toBeVisible();
  // Cancel returns to the popup and keeps the typed input.
  await page.locator('#confirm-modal-cancel').click();
  await expect(dialog).not.toHaveClass(/open/);
  await expect(pop).toBeVisible();
  await expect(page.locator('#edit-title')).toHaveValue('Renamed by test');
  // Confirm closes without applying: canvas keeps the old title.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveClass(/open/);
  await page.locator('#confirm-modal-confirm').click();
  await expect(pop).toBeHidden();
  const titleAfter = await page.evaluate(
    () => (window as unknown as Hook).__lw.collab.ui.spec.nodes.find((n) => n.id === 'api')!.title,
  );
  expect(titleAfter).toBe(titleBefore);
  // Focus is back on the canvas and canvas keys work again.
  const focused = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
  expect(['canvas', 'BODY']).toContain(focused);
});

test('B-02 clean edit popup: Escape closes immediately with no dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
    w.collab.ui.editingNodeId = node.id;
    w.collab.openEditPopup(node, 300, 200);
  });
  await expect(page.locator('#edit-popup')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#edit-popup')).toBeHidden();
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/open/);
});

test('B-02 dirty edit popup: footer Cancel closes without dialog and without applying', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
    w.collab.ui.editingNodeId = node.id;
    w.collab.openEditPopup(node, 300, 200);
  });
  const titleBefore = await page.evaluate(
    () => (window as unknown as Hook).__lw.collab.ui.spec.nodes.find((n) => n.id === 'api')!.title,
  );
  await page.fill('#edit-title', 'Renamed by test');
  await page.locator('#edit-cancel').click();
  await expect(page.locator('#edit-popup')).toBeHidden();
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/open/);
  const titleAfter = await page.evaluate(
    () => (window as unknown as Hook).__lw.collab.ui.spec.nodes.find((n) => n.id === 'api')!.title,
  );
  expect(titleAfter).toBe(titleBefore);
});

test('B-02 dirty edit popup: header close button and click-outside ask first', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  const openEdit = (): Promise<void> =>
    page.evaluate(() => {
      const w = (window as unknown as Hook).__lw;
      const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
      w.collab.ui.editingNodeId = node.id;
      w.collab.openEditPopup(node, 300, 200);
    });
  // Header close button on a dirty form shows the dialog.
  await openEdit();
  await page.fill('#edit-title', 'X');
  await page.locator('#edit-close').click();
  await expect(page.locator('#confirm-modal')).toHaveClass(/open/);
  await expect(page.locator('#edit-popup')).toBeVisible();
  await page.locator('#confirm-modal-cancel').click();
  // Click outside on a dirty form also asks.
  await page.mouse.click(60, 600);
  await expect(page.locator('#confirm-modal')).toHaveClass(/open/);
  await page.locator('#confirm-modal-confirm').click();
  await expect(page.locator('#edit-popup')).toBeHidden();
});

test('B-02 dirty edge popup: Escape asks and Confirm keeps the old label', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    w.collab.openEdgePopup(w.collab.ui.spec.edges[0], 300, 200);
  });
  const pop = page.locator('#edge-popup');
  await expect(pop).toBeVisible();
  const edgeId = await page.evaluate(() => (window as unknown as Hook).__lw.collab.ui.spec.edges[0].id);
  const labelBefore = await page.evaluate(
    (id) => (window as unknown as Hook).__lw.collab.ui.spec.edges.find((e) => e.id === id)?.label ?? '',
    edgeId,
  );
  await page.fill('#edge-label', 'changed label');
  await page.keyboard.press('Escape');
  await expect(page.locator('#confirm-modal')).toHaveClass(/open/);
  await page.locator('#confirm-modal-confirm').click();
  await expect(pop).toBeHidden();
  const labelAfter = await page.evaluate(
    (id) => (window as unknown as Hook).__lw.collab.ui.spec.edges.find((e) => e.id === id)?.label ?? '',
    edgeId,
  );
  expect(labelAfter).toBe(labelBefore);
});

test('A5 click outside closes the edge popup; canvas keys blocked while open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    w.collab.openEdgePopup(w.collab.ui.spec.edges[0], 300, 200);
  });
  const pop = page.locator('#edge-popup');
  await expect(pop).toBeVisible();
  // A canvas shortcut key must not switch tools while the popup is open.
  // Move focus off the popup fields first so the key reaches the canvas handler.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const toolBefore = await page.evaluate(() => (window as unknown as Hook).__lw.collab.ui.mode);
  await page.keyboard.press('c'); // would switch to connect mode if not blocked
  const toolAfter = await page.evaluate(() => (window as unknown as Hook).__lw.collab.ui.mode);
  expect(toolBefore).toBe('select');
  expect(toolAfter).toBe('select');
  // Click on empty canvas area outside the popup closes it.
  await page.mouse.click(60, 200);
  await expect(pop).toBeHidden();
});

test('B-08 popups have a header with title, Esc hint and close; type list has a search filter', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  // Edit popup header.
  await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
    w.collab.ui.editingNodeId = node.id;
    w.collab.openEditPopup(node, 300, 200);
  });
  await expect(page.locator('#edit-popup .popup-head .popup-title')).toBeVisible();
  await expect(page.locator('#edit-popup .popup-head .kbd')).toHaveText('Esc');
  await expect(page.locator('#edit-popup .popup-head #edit-close')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#edit-popup')).toBeHidden();
  // Node type list search filters items.
  await page.click('#btn-add-node');
  const search = page.locator('#node-type-search');
  await expect(search).toBeVisible();
  const total = await page.locator('#node-type-dropdown .dropdown-item').count();
  await search.fill('actor');
  const visible = await page.locator('#node-type-dropdown .dropdown-item:visible').count();
  expect(visible).toBeGreaterThan(0);
  expect(visible).toBeLessThan(total);
});

test('B-08 context menu Delete and view-menu Clear/Delete are danger, separated', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page);
  const pt = await nodeCenter(page, 'api');
  await page.evaluate(([x, y]) => {
    document.getElementById('canvas')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
  }, [pt.x, pt.y]);
  await expect(page.locator('#context-menu')).toBeVisible();
  await expect(page.locator('#context-menu button[data-action="delete"].danger')).toBeVisible();
  await expect(page.locator('#context-menu .dropdown-sep')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.querySelector('#btn-view-menu') as HTMLElement).click());
  const menu = page.locator('#view-menu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('#btn-clear.danger')).toBeVisible();
  await expect(menu.locator('#btn-view-delete.danger')).toBeVisible();
  // Separator sits right before the dangerous Clear.
  const sep = menu.locator('.dropdown-sep').last();
  await expect(sep).toBeVisible();
  const clearBox = await menu.locator('#btn-clear').boundingBox();
  const sepBox = await sep.boundingBox();
  expect(clearBox!.y).toBeGreaterThan(sepBox!.y);
});
