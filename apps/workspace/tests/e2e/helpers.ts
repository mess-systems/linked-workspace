// SPDX-License-Identifier: AGPL-3.0-only
import { expect, request, type Page } from '@playwright/test';

// L-01: single source for the e2e port (playwright.config.ts uses the same env).
export const E2E_PORT = process.env.LW_E2E_PORT ?? '8196';
export const BASE = `http://127.0.0.1:${E2E_PORT}`;
export const LLM_BASE = `http://127.0.0.1:${process.env.LW_E2E_LLM_PORT ?? '8197'}`;
// lw-chg-019: base of the locally running demo Worker (playwright.config.ts webServer).
export const DEMO_BASE = `http://127.0.0.1:${process.env.LW_E2E_DEMO_PORT ?? '8198'}`;
export const ROOM = 'e2e-room';

export const SEED_PROJECT = {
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
        { elementId: 'db', x: 720, y: 300 },
      ],
      viewEdges: [{ relationId: 'r1' }, { relationId: 'r2' }],
    },
    { id: 'data-flow', name: 'Data Flow', viewNodes: [], viewEdges: [] },
    { id: 'system-context', name: 'System context', viewNodes: [], viewEdges: [] },
  ],
};

/** Load the editor page so the API context receives the lw_ui session cookie. */
export async function attachUiSession(
  ctx: Awaited<ReturnType<typeof request.newContext>>,
): Promise<void> {
  const home = await ctx.get('/');
  expect(home.ok(), `UI session bootstrap failed: ${home.status()}`).toBe(true);
}

/** APIRequestContext that already holds the UI session cookie (lw-chg-012). */
export async function apiContext(): Promise<Awaited<ReturnType<typeof request.newContext>>> {
  const ctx = await request.newContext({ baseURL: BASE });
  await attachUiSession(ctx);
  return ctx;
}

export async function seedModel(room = ROOM): Promise<void> {
  const ctx = await apiContext();
  const res = await ctx.post(`/api/models/${room}/save`, { data: { project: SEED_PROJECT } });
  expect(res.ok(), `seed save failed: ${res.status()} ${await res.text()}`).toBe(true);
  await ctx.dispose();
}

type Lw = {
  collab: {
    ui: {
      spec: { nodes: { id: string; x: number; y: number; width?: number; height?: number }[] };
      activeViewId: string;
      scale: number;
      offsetX: number;
      offsetY: number;
    };
  };
  ydoc: unknown;
};

export function lw(page: Page): Promise<Lw> {
  return page.evaluate(() => (window as unknown as { __lw: Lw }).__lw);
}

/** Open the diagram for ROOM via hash routing (same path as clicking a model in the nav). */
export async function openRoom(page: Page, room = ROOM): Promise<void> {
  // L-02: a native browser dialog in e2e is a bug — fail the test.
  page.on('dialog', (d) => {
    throw new Error(`native dialog appeared (${d.type()}): ${d.message()}`);
  });
  await page.goto(`/#model/${room}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(
    () =>
      (window as unknown as { __lw?: unknown }).__lw !== undefined &&
      // L-12: the label is localized — check the status dot, not the text.
      document.getElementById('collab-status')?.classList.contains('connected'),
    undefined,
    { timeout: 30_000 },
  );
  // Wait until the seeded nodes are rendered into ui.spec.
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __lw?: Lw };
      return (w.__lw?.collab.ui.spec.nodes.length ?? 0) >= 3;
    },
    undefined,
    { timeout: 30_000 },
  );
}

/** Screen (client) coordinates of the center of a rendered node, via the __lw hook. */
export async function nodeCenter(page: Page, nodeId: string): Promise<{ x: number; y: number }> {
  return page.evaluate((id) => {
    const w = (window as unknown as { __lw: Lw }).__lw;
    const canvas = document.getElementById('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const n = w.collab.ui.spec.nodes.find((x) => x.id === id)!;
    const { scale, offsetX, offsetY } = w.collab.ui;
    const bw = n.x + (n.width ?? 180) / 2;
    const bh = n.y + (n.height ?? 57) / 2;
    const sx = offsetX + bw * scale;
    const sy = offsetY + bh * scale;
    // lw-chg-003: sx/sy are CSS pixels; the backing store is css * dpr.
    return {
      x: rect.left + sx,
      y: rect.top + sy,
    };
  }, nodeId);
}

export async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.evaluate((t) => {
    localStorage.setItem('linked-workspace.theme', t);
    document.documentElement.setAttribute('data-theme', t);
    document.dispatchEvent(new CustomEvent('linked-workspace:theme-changed'));
  }, theme);
}
