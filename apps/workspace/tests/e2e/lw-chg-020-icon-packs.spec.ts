// SPDX-License-Identifier: AGPL-3.0-only
// [lw-chg-020-canvas-type-icons] e2e: an element with matching
// provider+kind properties renders the fixture pack icon on canvas (AC-2,
// data-only fixture pack AC-4); elements without a match keep the fallback
// (AC-3); the Library panel lists the pack with license and source (AC-5).
// Three viewports each.
import { expect, test } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { apiContext, openRoom, seedModel } from './helpers.js';

const ROOM = 'lw-chg-020-room';
const CHANGE = 'lw-chg-020-canvas-type-icons';

const PACK_PROJECT = {
  name: 'packs',
  elements: [
    { id: 'vm', type: 'NODE', name: 'VM', properties: { provider: 'fixturecloud', kind: 'compute' } },
    { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'DB', properties: { provider: 'fixturecloud' } },
    { id: 'plain', type: 'APPLICATION_COMPONENT', name: 'Plain' },
  ],
  relations: [],
  views: [
    {
      id: 'default',
      name: 'Default',
      viewNodes: [
        { elementId: 'vm', x: 100, y: 100 },
        { elementId: 'db', x: 400, y: 100 },
        { elementId: 'plain', x: 700, y: 100 },
      ],
      viewEdges: [],
    },
  ],
};

test.beforeAll(async () => {
  await seedModel(ROOM);
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${ROOM}/save`, { data: { project: PACK_PROJECT } });
  expect(res.ok(), `seed ${ROOM} failed: ${res.status()}`).toBe(true);
  await ctx.dispose();
});

forEachViewport(`[${CHANGE}/AC-2] matching elements render the pack icon; AC-4 the fixture pack is pure data`, async ({ page }) => {
  await openRoom(page, ROOM);
  // The canvas hook lists the node ids that drew a pack icon this frame.
  await expect
    .poll(async () => (await page.locator('#canvas').getAttribute('data-pack-icons')) ?? '', { timeout: 10_000 })
    .toContain('vm');
  const icons = (await page.locator('#canvas').getAttribute('data-pack-icons')) ?? '';
  expect(icons).toContain('db'); // provider+type match (SYSTEM_SOFTWARE)
  expect(icons).not.toContain('plain'); // no provider property -> fallback
  // The fixture pack is not in public/: its SVGs must still reach the browser,
  // served from the loaded packs (the e2e server runs with LW_ICON_PACKS_DIR).
  const svg = await page.evaluate(async () => {
    const r = await fetch('/icons/packs/fixture-vendor/compute.svg');
    return r.ok ? await r.text() : '';
  });
  expect(svg).toContain('<svg');
});

forEachViewport(`[${CHANGE}/AC-3] without packs the fallback renders identically (no pack icons drawn)`, async ({ page }) => {
  await page.route('**/api/icon-packs', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ packs: [] }) }),
  );
  await openRoom(page, ROOM);
  await expect
    .poll(async () => (await page.locator('#canvas').getAttribute('data-pack-icons')) ?? 'unset', { timeout: 10_000 })
    .toBe('');
});

forEachViewport(`[${CHANGE}/AC-5] the Library panel lists the pack with license and source`, async ({ page }) => {
  await openRoom(page, ROOM);
  await page.click('#btn-library');
  const pack = page.locator('[data-testid="icon-pack-fixture-vendor"]');
  await expect(pack).toBeVisible();
  await expect(pack).toContainText('Fixture Vendor Icons');
  await expect(pack).toContainText('CC0-1.0');
  await expect(pack.locator('a.library-pack-source')).toHaveAttribute('href', 'https://example.com/fixture-vendor-icons');
});

// lw-chg-027 follow-up: the aws pack is pure data (own CC0 drawings); elements with
// provider=aws + kind resolve its icons exactly like the fixture pack.
const AWS_ROOM = 'lw-chg-020-aws-room';
const AWS_PROJECT = {
  name: 'aws packs',
  elements: [
    { id: 'sub', type: 'NODE', name: 'Subnet', properties: { provider: 'aws', kind: 'subnet' } },
    { id: 'vpc', type: 'NODE', name: 'VPC', properties: { provider: 'aws', kind: 'network' } },
    { id: 'gw', type: 'NODE', name: 'IGW', properties: { provider: 'aws', kind: 'internet-gateway' } },
  ],
  relations: [],
  views: [
    {
      id: 'default',
      name: 'Default',
      viewNodes: [
        { elementId: 'sub', x: 100, y: 100 },
        { elementId: 'vpc', x: 400, y: 100 },
        { elementId: 'gw', x: 700, y: 100 },
      ],
      viewEdges: [],
    },
  ],
};

test.beforeAll(async () => {
  await seedModel(AWS_ROOM);
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${AWS_ROOM}/save`, { data: { project: AWS_PROJECT } });
  expect(res.ok(), `seed ${AWS_ROOM} failed: ${res.status()}`).toBe(true);
  await ctx.dispose();
});

forEachViewport(`[${CHANGE}/AC-2] aws pack icons resolve from provider+kind (data-only pack)`, async ({ page }) => {
  await openRoom(page, AWS_ROOM);
  await expect
    .poll(async () => (await page.locator('#canvas').getAttribute('data-pack-icons')) ?? '', { timeout: 10_000 })
    .toContain('sub');
  const icons = (await page.locator('#canvas').getAttribute('data-pack-icons')) ?? '';
  expect(icons).toContain('vpc');
  expect(icons).toContain('gw');
});

forEachViewport(`[${CHANGE}/AC-5] the Library panel lists the aws pack with license and source`, async ({ page }) => {
  await openRoom(page, AWS_ROOM);
  await page.click('#btn-library');
  const pack = page.locator('[data-testid="icon-pack-aws"]');
  await expect(pack).toBeVisible();
  await expect(pack).toContainText('CC0-1.0');
  await expect(pack.locator('a.library-pack-source')).toHaveAttribute(
    'href',
    'https://github.com/mess-systems/linked-workspace/tree/main/apps/workspace/public/icons/packs/aws',
  );
});
