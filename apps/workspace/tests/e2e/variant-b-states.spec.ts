// SPDX-License-Identifier: AGPL-3.0-only
// Variant B e2e: four approved states (Figma page 03, frames B Light/Dark 1-4),
// Ctrl+K palette, Promote disabled rule, screenshots for visual comparison.
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { nodeCenter, openRoom, seedModel, setTheme, lw } from './helpers.js';

// Side-effect shots for local visual checks; never rewrite docs/screenshots/.
const SHOTS = 'test-results/screenshots/variant-b';

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  await seedModel();
});

test('state 1 — nothing selected: island, zoom, minimap, status bar, export menu', async ({ page }) => {
  await openRoom(page);
  await setTheme(page, 'light');
  await expect(page.locator('#tool-island')).toBeVisible();
  await expect(page.locator('#zoom-block')).toBeVisible();
  await expect(page.locator('#minimap')).toBeVisible();
  await expect(page.locator('#statusbar')).toContainText('connected');
  await expect(page.locator('#statusbar')).toContainText('3 nodes · 2 edges · 3 views');
  // One Export menu with separate items (EDT-002 acceptance).
  await page.click('#btn-export-menu');
  const menu = page.locator('#export-menu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('.dropdown-item')).toHaveCount(6);
  await expect(menu.locator('.menu-title')).toContainText(/export active view/i);
  await page.click('#btn-export-menu');
  // Group/Promote visible in the island, disabled with empty selection.
  await expect(page.locator('#btn-create-group')).toBeDisabled();
  await expect(page.locator('#btn-promote-grouping')).toBeDisabled();
  await page.screenshot({ path: `${SHOTS}/b-light-state-1.png` });
});

test('state 2 — node selected: selection panel, Promote disabled, save dot after edit', async ({ page }) => {
  await openRoom(page);
  const pt = await nodeCenter(page, 'api');
  await page.mouse.click(pt.x, pt.y);
  const bar = page.locator('#selection-toolbar');
  await expect(bar).toBeVisible();
  await expect(page.locator('#btn-sel-group')).toBeEnabled();
  await expect(page.locator('#btn-sel-promote')).toBeDisabled(); // not a group
  // Drag the node -> unsaved changes -> Save shows the signal dot.
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  await page.mouse.move(pt.x + 40, pt.y + 30, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#save-dot')).toBeVisible();
  await expect(page.locator('#save-label')).toHaveText('Save');
  await page.screenshot({ path: `${SHOTS}/b-light-state-2.png` });
});

test('state 3 — agent proposal draft: banner "not applied", dock on Agent tab', async ({ page }) => {
  await openRoom(page);
  // Simulate an unapplied agent proposal through the e2e hook.
  await page.evaluate(() => {
    const w = window as unknown as {
      __lw: {
        collab: {
          agent: { proposalSpec: unknown };
          ui: { dirty: boolean; spec: { nodes: unknown[]; edges: unknown[] } };
        };
        ydoc: { getMap: (k: string) => Map<string, unknown> };
      };
    };
    // Proposal = whole current view + 1 new node + 1 new edge -> exactly 2 changes.
    const spec = w.__lw.collab.ui.spec;
    w.__lw.collab.agent.proposalSpec = {
      nodes: [...spec.nodes, { id: 'audit-log', x: 560, y: 500 }],
      edges: [...spec.edges, { id: 'r3', source: 'api', target: 'audit-log' }],
    };
    // Trigger a doc update so updateBadge() re-renders the banner.
    w.__lw.ydoc.getMap('meta').set('__e2e_touch', Date.now());
  });
  const banner = page.locator('#draft-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('not applied');
  // Real change count: proposal = whole current view (3 nodes, 2 edges) + 1 new node + 1 new edge = 2 changes.
  await expect(banner).toContainText('2 changes');
  // "Changes only" filters the ghost underlay to added/changed elements.
  await page.click('#draft-filter-changes');
  await expect(page.locator('#draft-filter-changes')).toHaveClass(/active/);
  await expect(page.locator('#draft-filter-all')).not.toHaveClass(/active/);
  // Open the Agent dock from the top bar.
  await page.click('#btn-agent');
  await expect(page.locator('#right-dock.open')).toBeVisible();
  await expect(page.locator('#agent-panel.active')).toBeVisible();
  await expect(page.locator('#diagram-pane.dock-open')).toHaveCount(1);
  // Dock open: canvas narrows, zoom above island, minimap top-right.
  const zoomBottom = await page.locator('#zoom-block').evaluate((el) => el.getBoundingClientRect().bottom);
  const islandTop = await page.locator('#tool-island').evaluate((el) => el.getBoundingClientRect().top);
  expect(zoomBottom).toBeLessThanOrEqual(islandTop);
  await page.screenshot({ path: `${SHOTS}/b-light-state-3.png` });
});

test('state 4 — command palette via Ctrl+K, "layout" highlights Auto layout', async ({ page }) => {
  await openRoom(page);
  await page.keyboard.press('Control+k');
  const overlay = page.locator('#palette-overlay');
  await expect(overlay).toBeVisible();
  await expect(page.locator('#btn-palette')).toHaveClass(/active/);
  await page.fill('#palette-search', 'layout');
  const active = page.locator('.palette-item.active');
  await expect(active).toContainText('Auto layout');
  await page.screenshot({ path: `${SHOTS}/b-light-state-4.png` });
  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
  await expect(page.locator('#btn-palette')).not.toHaveClass(/active/);
});

test('dark theme — same four states render in dark', async ({ page }) => {
  await openRoom(page);
  await setTheme(page, 'dark');
  await page.screenshot({ path: `${SHOTS}/b-dark-state-1.png` });
  const pt = await nodeCenter(page, 'analyst');
  await page.mouse.click(pt.x, pt.y);
  await expect(page.locator('#selection-toolbar')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/b-dark-state-2.png` });
  await page.evaluate(() => {
    const w = window as unknown as {
      __lw: { collab: { agent: { proposalSpec: unknown } }; ydoc: { getMap: (k: string) => Map<string, unknown> } };
    };
    w.__lw.collab.agent.proposalSpec = { nodes: [{ id: 'x', x: 1, y: 1 }], edges: [] };
    w.__lw.ydoc.getMap('meta').set('__e2e_touch', Date.now());
  });
  await page.click('#btn-agent');
  await expect(page.locator('#draft-banner')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/b-dark-state-3.png` });
  await page.locator('#topbar').click({ position: { x: 700, y: 24 } }); // move focus out of the agent composer
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette-overlay')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/b-dark-state-4.png` });
});

test('promote enabled only for a group selection', async ({ page }) => {
  await openRoom(page);
  // Select two nodes with a marquee around api+db, then group them.
  const a = await nodeCenter(page, 'api');
  const b = await nodeCenter(page, 'db');
  await page.mouse.move(Math.min(a.x, b.x) - 30, Math.min(a.y, b.y) - 30);
  await page.mouse.down();
  await page.mouse.move(Math.max(a.x, b.x) + 30, Math.max(a.y, b.y) + 30, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#btn-create-group')).toBeEnabled();
  await page.keyboard.press('Control+g');
  // A grouping frame is now selected -> Promote becomes enabled.
  const groupId = await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; type: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.type === 'GROUPING')?.id ?? null;
  });
  const gpt = await nodeCenter(page, groupId as unknown as string);
  await page.mouse.click(gpt.x, gpt.y);
  await expect(page.locator('#btn-promote-grouping')).toBeEnabled();
  await expect(page.locator('#btn-sel-promote')).toBeEnabled();
});
