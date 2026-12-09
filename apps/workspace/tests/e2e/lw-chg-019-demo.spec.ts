// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-019 e2e against the locally running demo Worker
// (deploy/cloudflare/src/dev-server.ts, started by playwright.config.ts):
// the start flow, the sample AWS workspace on the canvas, and the demo-mode
// editor surface (agent off, MCP panel, footer with licence and source).
import { expect, test, type Page } from '@playwright/test';
import { DEMO_BASE, nodeCenter } from './helpers.js';
import { forEachViewport } from './viewports.js';

type Lw = {
  collab: {
    ui: {
      spec: {
        nodes: { id: string; title: string }[];
        edges: { id: string; label?: string }[];
      };
    };
  };
};

const MODEL_ID = 'serverless-web-app';

/** Open the start page, pass the local check, and wait for the editor. */
async function startDemoSession(page: Page): Promise<void> {
  await page.goto(`${DEMO_BASE}/`);
  const startBtn = page.locator('[data-testid="btn-start-demo"]');
  await expect(startBtn).toBeVisible({ timeout: 15_000 });
  await startBtn.click();
  // The session server boots asynchronously: every proxied path answers 202
  // "starting" until it is ready. Poll the API, and only then load the editor
  // with the model hash — a 202 page meta-refresh would reload without the
  // URL fragment and the app would open the default room instead.
  await expect.poll(
    async () => (await page.request.get(`${DEMO_BASE}/api/workspace`)).status(),
    { timeout: 60_000, intervals: [500, 1000, 2000] },
  ).toBe(200);
  // Full navigation (the query forces a reload; a bare hash change would not)
  // so the app mounts with the model hash and opens the sample model directly.
  await page.goto(`${DEMO_BASE}/?m=1#model/${MODEL_ID}`);
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __lw?: Lw };
      return w.__lw !== undefined && w.__lw.collab.ui.spec.nodes.length >= 7;
    },
    undefined,
    { timeout: 45_000 },
  );
}

test('[lw-chg-019-public-demo-cloudflare/AC-1] starting a session opens the editor with the AWS sample model, and an element can be edited', async ({ page }) => {
  await startDemoSession(page);

  // The canvas shows the sample model: 7 elements, 6 labelled relations.
  const state = await page.evaluate(() => (window as unknown as { __lw: Lw }).__lw);
  expect(state.collab.ui.spec.nodes).toHaveLength(7);
  expect(state.collab.ui.spec.edges).toHaveLength(6);
  const titles = state.collab.ui.spec.nodes.map((n) => n.title).sort();
  expect(titles).toEqual(
    ['Amazon API Gateway', 'Amazon CloudFront', 'Amazon DynamoDB', 'Amazon S3', 'AWS Lambda', 'Web user', 'orders-api.zip'].sort(),
  );
  const labels = state.collab.ui.spec.edges.map((e) => e.label ?? '').filter(Boolean);
  expect(labels).toHaveLength(6);

  // The server reports demo mode with the running source ref.
  const info = await page.request.get(`${DEMO_BASE}/api/workspace`);
  expect(info.status()).toBe(200);
  const body = await info.json();
  expect(body.demoMode).toBe(true);
  expect(typeof body.sourceRef).toBe('string');
  expect(body.sourceRef.length).toBeGreaterThan(0);

  // Edit an element through the UI: double-click the node, rename, save.
  const pt = await nodeCenter(page, 'lambda');
  await page.mouse.dblclick(pt.x, pt.y);
  const popup = page.locator('#edit-popup');
  await expect(popup).toBeVisible({ timeout: 10_000 });
  await page.fill('#edit-title', 'Orders API handler');
  await page.click('#edit-save');
  await expect(popup).toBeHidden({ timeout: 10_000 });
  const after = await page.evaluate(
    () => (window as unknown as { __lw: Lw }).__lw.collab.ui.spec.nodes.find((n) => n.id === 'lambda')!.title,
  );
  expect(after).toBe('Orders API handler');
});

test('[lw-chg-019-public-demo-cloudflare/AC-13] the built-in agent is off: UI hidden and agent routes answer 404 NOT_FOUND', async ({ page }) => {
  await startDemoSession(page);

  await expect(page.locator('#btn-agent')).toBeHidden();
  await expect(page.locator('#dock-tab-agent')).toBeHidden();
  await page.click('#btn-settings');
  await expect(page.locator('#settings-modal')).toBeVisible();
  await expect(page.locator('#settings-nav-agent')).toBeHidden();

  for (const path of ['/api/settings/agent', '/api/settings/agent/test', '/api/agent/diagram']) {
    const method = path.endsWith('/test') ? 'POST' : 'GET';
    const res = await page.request.fetch(`${DEMO_BASE}${path}`, { method });
    expect(res.status(), `${method} ${path}`).toBe(404);
    const body = await res.json();
    expect(body.code, `${method} ${path}`).toBe('NOT_FOUND');
  }
});

test('[lw-chg-019-public-demo-cloudflare/AC-14] "Connect your agent" shows the session MCP address', async ({ page }) => {
  await startDemoSession(page);

  const btn = page.locator('#btn-connect-agent');
  await expect(btn).toBeVisible();
  await btn.click();
  const panel = page.locator('#connect-agent-panel');
  await expect(panel).toBeVisible();
  const url = await page.locator('#demo-mcp-url').textContent();
  expect(url).toMatch(new RegExp(`^${DEMO_BASE.replace(/[/.]/g, (c) => '\\' + c)}/mcp/\\S+\\.\\S+$`));
});

test('[lw-chg-019-public-demo-cloudflare/AC-15] the footer names the AGPL-3.0-only licence and links the running source commit', async ({ page }) => {
  await startDemoSession(page);

  const footer = page.locator('#demo-footer');
  await expect(footer).toBeVisible();
  const info = await (await page.request.get(`${DEMO_BASE}/api/workspace`)).json();
  expect(info.demoMode).toBe(true);
  const ref = info.sourceRef as string;
  await expect(page.locator('#demo-licence-link')).toHaveAttribute('href', new RegExp(`/blob/${ref}/LICENSE$`));
  await expect(page.locator('#demo-source-link')).toHaveAttribute('href', new RegExp(`/tree/${ref}$`));
  await expect(page.locator('#demo-source-ref')).toHaveText(ref);
  await expect(page.locator('#demo-session-badge')).toBeVisible();
});

forEachViewport(
  '[lw-chg-019-public-demo-cloudflare/AC-15] the demo editor has no horizontal overflow and the footer stays inside the window',
  async ({ page, viewport }) => {
    test.setTimeout(180_000);
    await startDemoSession(page);
    await expect(page.locator('#demo-footer')).toBeVisible();
    const box = await page.locator('#demo-footer').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  },
);
