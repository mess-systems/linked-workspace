// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P7.3 e2e: the presentation-profile switcher in the view bar.
 *
 * AC-47 (PRF-1) Switching the view from one built-in profile to the other
 * keeps every element's type, name, id and relations; only the look changes.
 *
 * The test drives the real select (#profile-select), reads the live render
 * model through the __lw test hook, and proves the semantic identity of the
 * nodes is untouched while the style actually changes.
 */
import { expect, test } from '@playwright/test';
import { apiContext, openRoom } from './helpers.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';

const ROOM = 'lw-chg-032-profile-ac47';

const SEED = {
  name: 'e2e',
  elements: [
    { id: 'app', type: 'APPLICATION_COMPONENT', name: 'App' },
    { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'Catalog DB' },
    { id: 'user', type: 'BUSINESS_ACTOR', name: 'User' },
  ],
  relations: [{ id: 'r1', type: 'ACCESS', source: 'app', target: 'db', label: 'SQL' }],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'app', x: 300, y: 160 },
        { elementId: 'db', x: 300, y: 520 },
        { elementId: 'user', x: 700, y: 160 },
      ],
      viewEdges: [{ relationId: 'r1' }],
    },
  ],
};

type NodeState = { id: string; type: string; title: string; strokeColor?: string; bodyFill?: string };

test.beforeAll(async () => {
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${ROOM}/save`, { data: { project: SEED } });
  expect(res.ok(), `seed save failed: ${res.status()} ${await res.text()}`).toBe(true);
  await ctx.dispose();
});

async function nodes(page: import('@playwright/test').Page): Promise<NodeState[]> {
  return page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: NodeState[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      strokeColor: n.strokeColor,
      bodyFill: n.bodyFill,
    }));
  });
}

test(`[${CHANGE}/AC-47] switching the built-in profile keeps semantics and changes only the look`, async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);

  const select = page.locator('#profile-select');
  await expect(select).toBeVisible();
  await expect(select).toHaveValue('brand');

  const before = await nodes(page);
  expect(before.length).toBeGreaterThanOrEqual(2);

  // Switch to the plain built-in profile through the real UI control.
  await select.selectOption('plain');
  await page.waitForFunction(
    () => {
      const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { strokeColor?: string }[] } } } } }).__lw;
      return w.collab.ui.spec.nodes.some((n) => n.strokeColor === '#424A53');
    },
    undefined,
    { timeout: 10_000 },
  );

  const plain = await nodes(page);
  // Every element keeps its id, type and name.
  expect(plain.map((n) => [n.id, n.type, n.title])).toEqual(before.map((n) => [n.id, n.type, n.title]));
  // The look actually changed (plain is monochrome gray).
  expect(plain.some((n) => n.strokeColor === '#424A53')).toBe(true);
  expect(plain.map((n) => n.strokeColor)).not.toEqual(before.map((n) => n.strokeColor));

  // Switch back: the brand look returns and semantics still hold.
  await select.selectOption('brand');
  await page.waitForFunction(
    (prev) => {
      const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { strokeColor?: string }[] } } } } }).__lw;
      const now = w.collab.ui.spec.nodes.map((n) => n.strokeColor);
      return JSON.stringify(now) === JSON.stringify(prev);
    },
    before.map((n) => n.strokeColor),
    { timeout: 10_000 },
  );
  const restored = await nodes(page);
  expect(restored.map((n) => [n.id, n.type, n.title])).toEqual(before.map((n) => [n.id, n.type, n.title]));

  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
});
