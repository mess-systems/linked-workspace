// SPDX-License-Identifier: AGPL-3.0-only
// C-05 e2e: live CIDR highlight on the canvas. Open the cloud template, select
// a subnet frame, assert the canvas exposes the highlighted arch ids
// (self + parent network + sibling subnets) via data-cidr-highlight and no
// overlap flag; a second model with an edited overlapping CIDR shows
// data-cidr-overlap="true". Main scenario runs on two viewports.
import { expect, request, test, type Page } from '@playwright/test';
import { BASE, openRoom } from './helpers.js';

const SIZES = [
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1024x640', width: 1024, height: 640 },
] as const;

const SUBNET = 'subnet-a-public';
const ALL_SUBNETS = [
  'subnet-a-public',
  'subnet-a-private',
  'subnet-a-data',
  'subnet-b-public',
  'subnet-b-private',
  'subnet-b-data',
];

async function instantiateCloud(): Promise<string> {
  const api = await request.newContext({ baseURL: BASE });
  const res = await api.post('/api/templates/cloud-web-service/instantiate', {
    data: { lang: 'en' },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { id: string };
  return body.id;
}

async function waitForTemplate(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __lw?: { collab: { ui: { spec: { nodes: unknown[] } } } } };
      return (w.__lw?.collab.ui.spec.nodes.length ?? 0) >= 35;
    },
    { timeout: 20_000 },
  );
}

/** Click the title strip (top-left inside the frame) of a grouping frame. */
async function clickFrame(page: Page, archId: string): Promise<void> {
  const pt = await page.evaluate((id) => {
    const w = window as unknown as {
      __lw: {
        collab: {
          ui: {
            spec: { nodes: { id: string; archElementId?: string; x: number; y: number; width?: number; height?: number }[] };
            scale: number;
            offsetX: number;
            offsetY: number;
          };
        };
      };
    };
    const n = w.__lw.collab.ui.spec.nodes.find((x) => x.archElementId === id);
    if (!n) return null;
    const ui = w.__lw.collab.ui;
    const canvas = document.getElementById('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    // worldToScreen: screen = world * scale + offset; then map canvas px to CSS px.
    const sx = (n.x + 14 / ui.scale) * ui.scale + ui.offsetX;
    const sy = (n.y + 5 / ui.scale) * ui.scale + ui.offsetY;
    return {
      x: rect.left + (sx * rect.width) / canvas.width,
      y: rect.top + (sy * rect.height) / canvas.height,
    };
  }, archId);
  expect(pt).not.toBeNull();
  await page.mouse.click(pt!.x, pt!.y);
}

async function highlightedIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const c = document.getElementById('canvas') as HTMLCanvasElement;
    return (c.dataset.cidrHighlight ?? '').split(' ').filter(Boolean);
  });
}

for (const size of SIZES) {
  test(`C-05 selecting a subnet highlights network + sibling subnets @ ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const modelId = await instantiateCloud();
    await openRoom(page, modelId);
    await waitForTemplate(page);

    await clickFrame(page, SUBNET);
    await expect
      .poll(async () => highlightedIds(page), { timeout: 5_000 })
      .toEqual(expect.arrayContaining(['network', ...ALL_SUBNETS]));
    expect(await page.evaluate(() => (document.getElementById('canvas') as HTMLCanvasElement).dataset.cidrOverlap)).toBe('false');

    // Deselect clears the highlight.
    await page.keyboard.press('Escape');
    await expect
      .poll(async () => highlightedIds(page), { timeout: 5_000 })
      .toEqual([]);
  });
}

test('C-05 overlapping sibling CIDR shows the overlap flag', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const modelId = await instantiateCloud();

  // Edit subnet-a-private to an overlapping CIDR via the save API.
  const api = await request.newContext({ baseURL: BASE });
  const got = await api.get(`/api/models/${encodeURIComponent(modelId)}`);
  expect(got.status()).toBe(200);
  const project = (await got.json()) as {
    elements: { id: string; properties?: Record<string, string> }[];
  };
  // Remap the instantiated template (its shipped CIDRs are already excluded
  // from the private-address check) onto RFC 5737 TEST-NET-1 so this spec
  // itself contains no RFC1918 addresses. Six /27 slices sit inside
  // 192.0.2.0/24; subnet-a-private is then set to 192.0.2.16/28, which
  // overlaps subnet-a-public (192.0.2.0/27).
  const cidrs: Record<string, string> = {
    network: '192.0.2.0/24',
    'subnet-a-public': '192.0.2.0/27',
    'subnet-a-private': '192.0.2.16/28',
    'subnet-a-data': '192.0.2.32/27',
    'subnet-b-public': '192.0.2.64/27',
    'subnet-b-private': '192.0.2.96/27',
    'subnet-b-data': '192.0.2.128/27',
  };
  for (const [id, cidr] of Object.entries(cidrs)) {
    const el = project.elements.find((e) => e.id === id);
    expect(el).toBeDefined();
    el!.properties ??= {};
    el!.properties['cloud.cidr'] = cidr;
  }
  const saved = await api.post(`/api/models/${encodeURIComponent(modelId)}/save`, { data: { project } });
  expect(saved.status()).toBe(200);

  await openRoom(page, modelId);
  await waitForTemplate(page);
  await clickFrame(page, SUBNET);
  await expect
    .poll(async () => highlightedIds(page), { timeout: 5_000 })
    .toEqual(expect.arrayContaining(['network', 'subnet-a-private']));
  await expect
    .poll(
      async () =>
        page.evaluate(() => (document.getElementById('canvas') as HTMLCanvasElement).dataset.cidrOverlap),
      { timeout: 5_000 },
    )
    .toBe('true');
});
