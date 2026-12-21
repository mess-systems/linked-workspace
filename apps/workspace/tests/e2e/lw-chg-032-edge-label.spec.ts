// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P5 e2e: inline edge label editor (design D).
 *
 * AC-27 double click on a label opens the editor with the text selected.
 * AC-28 Enter saves in one undo step (Ctrl+Z restores the old label).
 * AC-29 Escape cancels. AC-30 an empty value removes the label.
 * AC-31 read-only relations open the read-only dialog with the reason.
 * AC-32 the field sits on the label at 50% and 200% zoom.
 * AC-33 double click on the line away from the label opens the modal popup.
 * AC-34 Enter on a selected edge opens the editor.
 *
 * Each test uses its own room so a failure never cascades into the next test.
 */
import { expect, test, type Page } from '@playwright/test';
import { apiContext, openRoom, seedModel, SEED_PROJECT } from './helpers.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

type Hook = {
  __lw: {
    collab: {
      ui: {
        scale: number;
        selected: Set<string>;
        activeTimeLayerId: string;
        spec: {
          nodes: { id: string; x: number; y: number; width?: number; height?: number }[];
          edges: { id: string; label: string }[];
        };
      };
    };
    edgeLabelClientPoint: (edgeId: string) => { x: number; y: number } | null;
    edgeScreenPoint: (edgeId: string) => { x: number; y: number } | null;
    worldToClient: (x: number, y: number) => { x: number; y: number };
  };
};

const ROOMS = {
  ac27: 'lw-chg-032-lbl-ac27',
  ac28: 'lw-chg-032-lbl-ac28',
  ac29: 'lw-chg-032-lbl-ac29',
  ac30: 'lw-chg-032-lbl-ac30',
  ac31: 'lw-chg-032-lbl-ac31',
  ac31b: 'lw-chg-032-lbl-ac31b',
  ac32: 'lw-chg-032-lbl-ac32',
  ac33: 'lw-chg-032-lbl-ac33',
  ac34: 'lw-chg-032-lbl-ac34',
} as const;

test.beforeAll(async () => {
  for (const room of Object.values(ROOMS)) {
    await seedModel(room);
  }
  // AC-31 inherited case: a baseline relation with an active time layer on top.
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${ROOMS.ac31b}/save`, {
    data: {
      project: {
        ...SEED_PROJECT,
        timeLayers: [{ id: 'tl1', label: 'Later', orderIndex: 1, elementDeltas: [], relationDeltas: [] }],
      },
    },
  });
  expect(res.ok(), `seed save failed: ${res.status()} ${await res.text()}`).toBe(true);
  await ctx.dispose();
});

async function labelPoint(page: Page, edgeId: string): Promise<{ x: number; y: number }> {
  const pt = await page.evaluate((id) => {
    const w = (window as unknown as Hook).__lw;
    return w.edgeLabelClientPoint(id);
  }, edgeId);
  if (!pt) throw new Error(`no label point for ${edgeId}`);
  return pt;
}

async function edgeLabel(page: Page, edgeId: string): Promise<string> {
  return page.evaluate((id) => {
    const w = (window as unknown as Hook).__lw;
    return w.collab.ui.spec.edges.find((e) => e.id === id)?.label ?? '';
  }, edgeId);
}

async function waitForLabel(page: Page, edgeId: string, label: string): Promise<void> {
  await page.waitForFunction(
    ([id, want]) => {
      const w = (window as unknown as Hook).__lw;
      return (w.collab.ui.spec.edges.find((e) => e.id === id)?.label ?? '') === want;
    },
    [edgeId, label],
    { timeout: 10_000 },
  );
}

async function openEditorByDoubleClick(page: Page, edgeId: string): Promise<void> {
  const pt = await labelPoint(page, edgeId);
  await page.mouse.dblclick(pt.x, pt.y);
  await expect(page.locator('#edge-label-editor')).toBeVisible();
}

/** Zoom with the real toolbar buttons: reset to 100%, then step to the target. */
async function setZoom(page: Page, target: number): Promise<void> {
  await page.click('#zoom-label');
  await page.waitForFunction(
    () => (window as unknown as Hook).__lw.collab.ui.scale === 1,
    undefined,
    { timeout: 5_000 },
  );
  for (let i = 0; i < 12; i++) {
    const scale = await page.evaluate(() => (window as unknown as Hook).__lw.collab.ui.scale);
    if (scale === target) return;
    await page.click(scale < target ? '#btn-zoom-in' : '#btn-zoom-out');
    await page.waitForFunction(
      (prev) => (window as unknown as Hook).__lw.collab.ui.scale !== prev,
      scale,
      { timeout: 5_000 },
    );
  }
  throw new Error(`zoom ${target} not reached`);
}

test(`[${CHANGE}/AC-27] double click on a label opens the editor with the text selected`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac27);
  await openEditorByDoubleClick(page, 'r1');
  const input = page.locator('#edge-label-editor');
  await expect(input).toHaveValue('HTTPS');
  const sel = await input.evaluate((el: HTMLInputElement) => ({
    start: el.selectionStart,
    end: el.selectionEnd,
  }));
  expect(sel.start).toBe(0);
  expect(sel.end).toBe('HTTPS'.length);
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-28] Enter saves in one undo step`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac28);
  await openEditorByDoubleClick(page, 'r1');
  await page.locator('#edge-label-editor').fill('HTTPS2');
  await page.keyboard.press('Enter');
  await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  await waitForLabel(page, 'r1', 'HTTPS2');
  // One Ctrl+Z restores the old label.
  await page.keyboard.press('Control+z');
  await waitForLabel(page, 'r1', 'HTTPS');
});

test(`[${CHANGE}/AC-29] Escape cancels`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac29);
  await openEditorByDoubleClick(page, 'r1');
  await page.locator('#edge-label-editor').fill('ZZZ');
  await page.keyboard.press('Escape');
  await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  await expect.poll(() => edgeLabel(page, 'r1')).toBe('HTTPS');
});

test(`[${CHANGE}/AC-30] an empty value removes the label`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac30);
  await openEditorByDoubleClick(page, 'r1');
  await page.locator('#edge-label-editor').fill('');
  await page.keyboard.press('Enter');
  await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  await waitForLabel(page, 'r1', '');
});

test(`[${CHANGE}/AC-31] a read-only session opens the read-only dialog with the reason`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/?readonly=1#model/${ROOMS.ac31}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(
    () => {
      const w = (window as unknown as { __lw?: Hook['__lw'] }).__lw;
      return w !== undefined && w.collab.ui.spec.edges.length >= 2;
    },
    undefined,
    { timeout: 30_000 },
  );
  const pt = await labelPoint(page, 'r1');
  await page.mouse.dblclick(pt.x, pt.y);
  // No inline editor; the modal edge popup opens and shows the read-only reason.
  await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  await expect(page.locator('#edge-popup')).toBeVisible();
  await expect(page.locator('#edge-origin')).toContainText('Read-only session');
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-31] an inherited baseline relation in a time layer opens the read-only dialog`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac31b);
  // Activate the time layer through the Layer menu.
  await page.click('#btn-layer-menu');
  await page.click('#time-layer-buttons >> text=Later');
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      return w.collab.ui.activeTimeLayerId === 'tl1';
    },
    undefined,
    { timeout: 5_000 },
  );
  const pt = await labelPoint(page, 'r1');
  await page.mouse.dblclick(pt.x, pt.y);
  // r1 is a baseline relation: no inline editor, the dialog shows the reason.
  await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  await expect(page.locator('#edge-popup')).toBeVisible();
  await expect(page.locator('#edge-origin')).toContainText('Inherited baseline relation');
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-32] the field sits on the label at 50% and 200% zoom`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac32);
  for (const target of [0.5, 2]) {
    await setZoom(page, target);
    // Select the edge on its line, then open the editor with Enter (the
    // programmatic open works at any zoom, even below the label LOD gate).
    const linePt = await page.evaluate(() => {
      const w = (window as unknown as Hook).__lw;
      return w.edgeScreenPoint('r1');
    });
    if (!linePt) throw new Error('no edge point');
    await page.mouse.click(linePt.x, linePt.y);
    await page.keyboard.press('Enter');
    const input = page.locator('#edge-label-editor');
    await expect(input).toBeVisible();
    const box = await input.boundingBox();
    const labelPt = await labelPoint(page, 'r1');
    expect(box).not.toBeNull();
    const centerX = box!.x + box!.width / 2;
    const centerY = box!.y + box!.height / 2;
    // The field is centered on the label anchor at this zoom (within 2 px).
    expect(Math.abs(centerX - labelPt.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(centerY - labelPt.y)).toBeLessThanOrEqual(2);
    await page.keyboard.press('Escape');
    await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  }
});

test(`[${CHANGE}/AC-33] double click on the line away from the label opens the modal popup`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac33);
  // r2 runs api -> db horizontally; a point 10 world px right of api's right
  // edge at its vertical center is on the line but away from the label rect.
  const pt = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const api = w.collab.ui.spec.nodes.find((n) => n.id === 'api');
    if (!api) throw new Error('api node missing');
    const x = api.x + (api.width ?? 180) + 10;
    const y = api.y + (api.height ?? 80) / 2;
    return w.worldToClient(x, y);
  });
  await page.mouse.dblclick(pt.x, pt.y);
  await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  await expect(page.locator('#edge-popup')).toBeVisible();
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-34] Enter on a selected edge opens the editor`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac34);
  const linePt = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    return w.edgeScreenPoint('r1');
  });
  if (!linePt) throw new Error('no edge point');
  await page.mouse.click(linePt.x, linePt.y);
  await page.waitForFunction(
    () => {
      const w = (window as unknown as Hook).__lw;
      return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has('r1');
    },
    undefined,
    { timeout: 5_000 },
  );
  await page.keyboard.press('Enter');
  const input = page.locator('#edge-label-editor');
  await expect(input).toBeVisible();
  await expect(input).toHaveValue('HTTPS');
  await page.keyboard.press('Escape');
});
