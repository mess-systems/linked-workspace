// SPDX-License-Identifier: AGPL-3.0-only
// L-10 e2e: create a model from the cloud template via the command palette
// (RU locale -> Russian names), verify element/frame counts via the API, and
// check that Fit places the whole view inside a 1280x720 window.
// lw-chg-032 P2: templates are browsed through the palette's second step.
import { expect, request, test } from '@playwright/test';
import { BASE, openRoom, seedModel, lw } from './helpers.js';

const ROOM = 'l10-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test('L-10 create from template on RU: counts, zone frames, Russian names, Fit fits 1280x720', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);

  // Switch UI language to Russian (no reload — avoids WS reconnect races).
  await page.selectOption('select[data-lang-choice]', 'ru');

  // lw-chg-032 P2: open palette, select "New from template", pick from list.
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette-overlay')).toBeVisible();
  await page.fill('#palette-search', 'template');
  await page.keyboard.press('Enter');

  // Template step: wait for templates to load, then select the cloud template.
  const item = page.locator('[data-testid="tpl-item-cloud-web-service"]');
  await expect(item).toBeVisible({ timeout: 10_000 });
  await expect(item).toContainText('Облачный веб-сервис');
  await item.click();

  // New model opened via hash routing.
  await page.waitForFunction(() => location.hash.startsWith('#model/cloud-web-service-'), { timeout: 15_000 });
  const modelId = await page.evaluate(() => location.hash.slice('#model/'.length).split('/')[0]);

  // Wait until the canvas has the full template.
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __lw?: { collab: { ui: { spec: { nodes: unknown[] } } } } };
      return (w.__lw?.collab.ui.spec.nodes.length ?? 0) >= 35;
    },
    { timeout: 20_000 },
  );

  const state = await lw(page);
  expect(state.collab.ui.spec.nodes.length).toBe(35);

  // API-level checks: Russian names, zone frames, stable structure.
  const api = await request.newContext({ baseURL: BASE });
  const res = await api.get(`/api/models/${encodeURIComponent(modelId!)}`);
  expect(res.status()).toBe(200);
  const project = await res.json();
  expect(project.elements).toHaveLength(35);
  expect(project.relations).toHaveLength(50);
  const byId = new Map<string, { id: string; type: string; name: string; properties?: Record<string, string> }>(
    project.elements.map((e: { id: string; type: string; name: string; properties?: Record<string, string> }) => [e.id, e]),
  );
  expect(byId.get('lb')?.name).toBe('Балансировщик нагрузки');
  expect(byId.get('region')?.name).toBe('Регион eu-central-1');
  const zones = project.elements.filter((e: { properties?: Record<string, string> }) => e.properties?.['cloud.kind'] === 'zone');
  expect(zones).toHaveLength(2);
  const subnets = project.elements.filter((e: { properties?: Record<string, string> }) => e.properties?.['cloud.kind'] === 'subnet');
  expect(subnets).toHaveLength(6);
  // IGW assigned to the network.
  expect(
    project.relations.some(
      (r: { type: string; source: string; target: string }) => r.type === 'ASSIGNMENT' && r.source === 'igw' && r.target === 'network',
    ),
  ).toBe(true);
  await api.dispose();

  // Fit (F) must place every node fully inside the 1280x720 canvas.
  await page.keyboard.press('f');
  await page.waitForTimeout(300);
  const fit = await page.evaluate(() => {
    type SpecNode = { x: number; y: number; width?: number; height?: number };
    const w = window as unknown as {
      __lw: { collab: { ui: { spec: { nodes: SpecNode[] }; scale: number; offsetX: number; offsetY: number } } };
    };
    const canvas = document.querySelector<HTMLCanvasElement>('#diagram-pane canvas');
    const { spec, scale, offsetX, offsetY } = w.__lw.collab.ui;
    const cw = canvas?.width ?? 0;
    const ch = canvas?.height ?? 0;
    const rects = spec.nodes.map((n) => {
      const width = n.width ?? 160;
      const height = n.height ?? 64;
      return {
        left: n.x * scale + offsetX,
        top: n.y * scale + offsetY,
        right: (n.x + width) * scale + offsetX,
        bottom: (n.y + height) * scale + offsetY,
      };
    });
    return {
      cw,
      ch,
      outside: rects.filter((r) => r.left < -1 || r.top < -1 || r.right > cw + 1 || r.bottom > ch + 1).length,
      total: rects.length,
    };
  });
  expect(fit.cw).toBeGreaterThan(0);
  expect(fit.total).toBe(35);
  expect(fit.outside).toBe(0);
});

test('L-10 palette command "New from template" (EN) creates a model with English names', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);

  // lw-chg-032 P2: two-step flow — select command, then pick template.
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette-overlay')).toBeVisible();
  await page.fill('#palette-search', 'template');
  await page.keyboard.press('Enter');

  // Template step: select the first template.
  const item = page.locator('[data-testid^="tpl-item-"]').first();
  await expect(item).toBeVisible({ timeout: 10_000 });
  await item.click();

  await page.waitForFunction(() => location.hash.startsWith('#model/cloud-web-service-'), { timeout: 15_000 });
  const modelId = await page.evaluate(() => location.hash.slice('#model/'.length).split('/')[0]);

  const api = await request.newContext({ baseURL: BASE });
  const res = await api.get(`/api/models/${encodeURIComponent(modelId!)}`);
  const project = await res.json();
  const byId = new Map<string, { name: string }>(project.elements.map((e: { id: string; name: string }) => [e.id, e]));
  expect(byId.get('lb')?.name).toBe('Load Balancer');
  await api.dispose();
});

test('C-07 Library cloud section shows the nesting-rules note (Figma 46:1750)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await page.click('#btn-library');
  await expect(page.locator('#library-panel')).toBeVisible();
  const note = page.locator('[data-testid="cloud-nesting-rules"]');
  await expect(note).toBeVisible();
  await expect(note).toContainText('Nesting rules');
  await expect(note).toContainText('subnet lives only in a network');
  // Cloud presets are above the note.
  const preset = page.locator('[data-testid="cloud-preset-subnet"]');
  await expect(preset).toBeVisible();
});
