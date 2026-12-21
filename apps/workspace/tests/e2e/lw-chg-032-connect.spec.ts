// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P3 e2e: Connect (C) fixes and immediate relation creation.
 *
 * AC-19 drag and release creates a relation at once, label editor focused.
 * AC-20 click-click creates a relation the same way.
 * AC-21 release on empty canvas or Escape cancels (no relation, no preview).
 * AC-22 preview origin is unit-tested in connect-preview.test.ts.
 * AC-23 the second connection reuses the last used relation type.
 * AC-24 empty label is allowed; one Ctrl+Z removes the relation.
 * AC-25 a just-created relation stays editable through the edge dialog.
 * AC-26 a read-only session explains why Connect is unavailable.
 *
 * AC-23/AC-25 use a vertical seed layout (db below analyst) so the fresh
 * edge's route is not shadowed by the seeded edges; the default seed is
 * collinear and every route overlaps. Each test uses its own room.
 */
import { expect, test, type Page } from '@playwright/test';
import { apiContext, nodeCenter, openRoom, seedModel } from './helpers.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

type Hook = {
  __lw: {
    collab: {
      ui: {
        mode: string;
        scale: number;
        offsetX: number;
        offsetY: number;
        connectPreview: { startNodeId: string; endX: number; endY: number } | null;
        connectSource: string | null;
        selected: Set<string>;
        spec: {
          nodes: { id: string; x: number; y: number; width?: number; height?: number }[];
          edges: { id: string; label: string; relationType?: string; source: string; target: string }[];
        };
      };
    };
    edgeScreenPoint: (edgeId: string) => { x: number; y: number } | null;
    worldToClient: (x: number, y: number) => { x: number; y: number };
  };
};

/** Vertical layout: db below analyst, so a fresh analyst->db route is unique. */
const SEED_VERTICAL = {
  name: 'e2e',
  elements: [
    { id: 'analyst', type: 'BUSINESS_ACTOR', name: 'Analyst' },
    { id: 'api', type: 'APPLICATION_COMPONENT', name: 'API Gateway' },
    { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Catalog DB' },
  ],
  relations: [
    { id: 'r1', type: 'ACCESS', source: 'analyst', target: 'api', label: 'HTTPS' },
    { id: 'r2', type: 'ACCESS', source: 'api', target: 'db', label: 'SQL' },
  ],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'analyst', x: 200, y: 300 },
        { elementId: 'api', x: 460, y: 300 },
        { elementId: 'db', x: 200, y: 520 },
      ],
      viewEdges: [{ relationId: 'r1' }, { relationId: 'r2' }],
    },
  ],
};

const ROOMS = {
  ac19: 'lw-chg-032-con-ac19',
  ac20: 'lw-chg-032-con-ac20',
  ac21: 'lw-chg-032-con-ac21',
  ac21b: 'lw-chg-032-con-ac21b',
  ac23: 'lw-chg-032-con-ac23',
  ac24: 'lw-chg-032-con-ac24',
  ac25: 'lw-chg-032-con-ac25',
  ac26: 'lw-chg-032-con-ac26',
} as const;

test.beforeAll(async () => {
  for (const [key, room] of Object.entries(ROOMS)) {
    if (key === 'ac23' || key === 'ac25') continue; // custom seed below
    await seedModel(room);
  }
  const ctx = await apiContext();
  for (const room of [ROOMS.ac23, ROOMS.ac25]) {
    const res = await ctx.post(`/api/models/${room}/save`, { data: { project: SEED_VERTICAL } });
    expect(res.ok(), `seed save failed for ${room}: ${res.status()} ${await res.text()}`).toBe(true);
  }
  await ctx.dispose();
});

async function edgeCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as Hook).__lw.collab.ui.spec.edges.length);
}

async function waitForEdgeCount(page: Page, n: number): Promise<void> {
  await page.waitForFunction(
    (want) => (window as unknown as Hook).__lw.collab.ui.spec.edges.length === want,
    n,
    { timeout: 10_000 },
  );
}

/** The id of the edge that is not r1/r2 (the freshly created one). */
async function freshEdgeId(page: Page): Promise<string> {
  return page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const fresh = w.collab.ui.spec.edges.find((e) => e.id !== 'r1' && e.id !== 'r2');
    if (!fresh) throw new Error('no fresh edge');
    return fresh.id;
  });
}

async function freshEdgeType(page: Page): Promise<string | undefined> {
  return page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const fresh = w.collab.ui.spec.edges.find((e) => e.id !== 'r1' && e.id !== 'r2');
    return fresh?.relationType;
  });
}

/** A client point over the canvas that is over no node (with a world margin). */
async function emptyCanvasPoint(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const ui = w.collab.ui;
    const canvas = document.getElementById('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const candidates = [
      [0.5, 0.85],
      [0.5, 0.12],
      [0.12, 0.5],
      [0.88, 0.5],
      [0.5, 0.5],
    ];
    for (const [fx, fy] of candidates) {
      const cssX = rect.width * fx!;
      const cssY = rect.height * fy!;
      const wx = (cssX - ui.offsetX) / ui.scale;
      const wy = (cssY - ui.offsetY) / ui.scale;
      const nearNode = ui.spec.nodes.some((n) => {
        const nw = n.width ?? 180;
        const nh = n.height ?? 80;
        return wx >= n.x - 20 && wx <= n.x + nw + 20 && wy >= n.y - 20 && wy <= n.y + nh + 20;
      });
      if (!nearNode) return { x: rect.left + cssX, y: rect.top + cssY };
    }
    throw new Error('no empty canvas point found');
  });
}

/** Drag from node A to node B with the mouse (connect gesture). */
async function dragConnect(page: Page, fromId: string, toId: string): Promise<void> {
  const a = await nodeCenter(page, fromId);
  const b = await nodeCenter(page, toId);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

test(`[${CHANGE}/AC-19] drag and release creates a relation at once with the label editor focused`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac19);
  await page.click('#btn-connect');
  await dragConnect(page, 'analyst', 'db');
  await waitForEdgeCount(page, 3);
  // The relation exists at once with the session default type (first valid).
  expect(await freshEdgeType(page)).toBe('SERVING');
  // The inline label editor has focus on the new edge.
  await expect(page.locator('#edge-label-editor')).toBeVisible();
  const focused = await page.evaluate(() => {
    const el = document.getElementById('edge-label-editor');
    return document.activeElement === el;
  });
  expect(focused).toBe(true);
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-20] click-click creates a relation the same way`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac20);
  await page.click('#btn-connect');
  const a = await nodeCenter(page, 'analyst');
  const b = await nodeCenter(page, 'db');
  await page.mouse.click(a.x, a.y);
  await page.mouse.click(b.x, b.y);
  await waitForEdgeCount(page, 3);
  expect(await freshEdgeType(page)).toBe('SERVING');
  await expect(page.locator('#edge-label-editor')).toBeVisible();
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-21] release over empty canvas cancels`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac21);
  await page.click('#btn-connect');
  const a = await nodeCenter(page, 'analyst');
  const empty = await emptyCanvasPoint(page);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(empty.x, empty.y, { steps: 5 });
  await page.mouse.up();
  // No relation, no dashed preview left behind.
  await expect.poll(() => edgeCount(page)).toBe(2);
  const preview = await page.evaluate(() => (window as unknown as Hook).__lw.collab.ui.connectPreview);
  expect(preview).toBeNull();
});

test(`[${CHANGE}/AC-21] Escape cancels a pending connection`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac21b);
  await page.click('#btn-connect');
  const a = await nodeCenter(page, 'analyst');
  const b = await nodeCenter(page, 'db');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(() => edgeCount(page)).toBe(2);
  const state = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    return { preview: w.collab.ui.connectPreview, source: w.collab.ui.connectSource };
  });
  expect(state.preview).toBeNull();
  expect(state.source).toBeNull();
});

test(`[${CHANGE}/AC-23] the second connection reuses the last used relation type`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac23);
  await page.click('#btn-connect');
  // First connection: session default type.
  await dragConnect(page, 'analyst', 'db');
  await waitForEdgeCount(page, 3);
  expect(await freshEdgeType(page)).toBe('SERVING');
  await page.keyboard.press('Escape'); // close the label editor, keep the relation
  // Change the first relation's type through the edge dialog (select mode).
  await page.click('#btn-select');
  // The fresh analyst->db route is the vertical line at world x=290
  // (analyst bottom y=380 to db top y=520); its midpoint is unique.
  const linePt = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    return w.worldToClient(290, 450);
  });
  await page.mouse.dblclick(linePt.x, linePt.y);
  await expect(page.locator('#edge-popup')).toBeVisible();
  await page.selectOption('#edge-relation-type', 'ACCESS');
  await page.click('#edge-save');
  await expect(page.locator('#edge-popup')).toBeHidden();
  // Second connection reuses ACCESS (the last used type of the session).
  await page.click('#btn-connect');
  await dragConnect(page, 'api', 'db');
  await waitForEdgeCount(page, 4);
  const selectedType = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const id = [...w.collab.ui.selected][0];
    return w.collab.ui.spec.edges.find((e) => e.id === id)?.relationType;
  });
  expect(selectedType).toBe('ACCESS');
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-24] empty label is allowed and one Ctrl+Z removes the relation`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac24);
  await page.click('#btn-connect');
  await dragConnect(page, 'analyst', 'db');
  await waitForEdgeCount(page, 3);
  // The editor is open on the new edge; Escape leaves the relation without a label.
  await expect(page.locator('#edge-label-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#edge-label-editor')).toHaveCount(0);
  await expect.poll(() => edgeCount(page)).toBe(3);
  const label = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    const fresh = w.collab.ui.spec.edges.find((e) => e.id !== 'r1' && e.id !== 'r2');
    return fresh?.label ?? '';
  });
  expect(label).toBe('');
  // One Ctrl+Z removes the relation (creation was one undo step).
  await page.keyboard.press('Control+z');
  await waitForEdgeCount(page, 2);
});

test(`[${CHANGE}/AC-25] a just-created relation stays editable`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOMS.ac25);
  await page.click('#btn-connect');
  await dragConnect(page, 'analyst', 'db');
  await waitForEdgeCount(page, 3);
  await page.keyboard.press('Escape'); // close the label editor
  await page.click('#btn-select');
  const freshId = await freshEdgeId(page);
  // Same unique vertical route point as AC-23.
  const linePt = await page.evaluate(() => {
    const w = (window as unknown as Hook).__lw;
    return w.worldToClient(290, 450);
  });
  await page.mouse.dblclick(linePt.x, linePt.y);
  await expect(page.locator('#edge-popup')).toBeVisible();
  await page.fill('#edge-label', 'Checked');
  await page.click('#edge-save');
  await expect(page.locator('#edge-popup')).toBeHidden();
  await page.waitForFunction(
    (id) => {
      const w = (window as unknown as Hook).__lw;
      return w.collab.ui.spec.edges.find((e) => e.id === id)?.label === 'Checked';
    },
    freshId,
    { timeout: 10_000 },
  );
});

test(`[${CHANGE}/AC-26] a read-only session explains why Connect is unavailable`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/?readonly=1#model/${ROOMS.ac26}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(
    () => (window as unknown as { __lw?: Hook['__lw'] }).__lw !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  // Pressing C (the Connect shortcut) explains why it is unavailable.
  await page.keyboard.press('c');
  await expect(page.locator('#toast-region .toast')).toBeVisible();
  const mode = await page.evaluate(() => (window as unknown as Hook).__lw.collab.ui.mode);
  expect(mode).toBe('select');
});
