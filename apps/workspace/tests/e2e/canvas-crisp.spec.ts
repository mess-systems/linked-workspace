// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-003-crisp-canvas-brand-fonts e2e: canvas/minimap backing size at
// device pixel ratios 1, 1.5 and 2, runtime ratio change, resize, sharpness
// metric (Laplacian of a physical-pixel snapshot), discrete zoom steps with snap to 100%,
// brand fonts (Russian on Plex, Chinese on Noto slices, no CJK request without
// CJK text), pointer behaviour at every ratio.
import { expect, test, type Page } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';

const CHANGE = 'lw-chg-003-crisp-canvas-brand-fonts';
const ROOM = 'chg003-room';

const RU_PROJECT = {
  name: 'chg003-ru',
  elements: [
    { id: 'a', type: 'APPLICATION_SERVICE', name: 'Сервис А', properties: { note: 'привет' } },
    { id: 'b', type: 'SYSTEM_SOFTWARE', name: 'База данных' },
    { id: 'c', type: 'BUSINESS_ACTOR', name: 'Аналитик' },
  ],
  relations: [{ id: 'r1', type: 'FLOW', source: 'a', target: 'b', label: 'запрос' }],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'a', x: 100, y: 100 },
        { elementId: 'b', x: 400, y: 100 },
        { elementId: 'c', x: 250, y: 300 },
      ],
      viewEdges: [{ relationId: 'r1' }],
    },
  ],
};

const ZH_PROJECT = {
  name: 'chg003-zh',
  elements: [
    { id: 'a', type: 'APPLICATION_SERVICE', name: '云服务 A' },
    { id: 'b', type: 'SYSTEM_SOFTWARE', name: '数据库' },
    { id: 'c', type: 'BUSINESS_ACTOR', name: '分析师' },
  ],
  relations: [],
  views: [
    {
      id: 'default',
      name: 'Default View',
      viewNodes: [
        { elementId: 'a', x: 100, y: 100 },
        { elementId: 'b', x: 400, y: 100 },
        { elementId: 'c', x: 250, y: 300 },
      ],
      viewEdges: [],
    },
  ],
};

test.beforeAll(async () => {
  await seedModel(ROOM);
  await seedModel(`${ROOM}-ru`);
  await seedModel(`${ROOM}-zh`);
  const api0 = await (await import('@playwright/test')).request.newContext();
  const base0 = `http://127.0.0.1:${process.env.LW_E2E_PORT ?? '8196'}`;
  const zhRes = await api0.post(`${base0}/api/models/${ROOM}-zh/save`, { data: { project: ZH_PROJECT } });
  expect(zhRes.ok(), `ZH seed save failed: ${zhRes.status()} ${await zhRes.text()}`).toBe(true);
  await api0.dispose();
  const api = await (await import('@playwright/test')).request.newContext();
  const ruRes = await api.post(`http://127.0.0.1:${process.env.LW_E2E_PORT ?? '8196'}/api/models/${ROOM}-ru/save`, {
    data: { project: RU_PROJECT },
  });
  expect(ruRes.ok(), `RU seed save failed: ${ruRes.status()} ${await ruRes.text()}`).toBe(true);
  await api.dispose();
});

/** Sharpness of a physical-pixel snapshot of the canvas.
 * The Laplacian is taken on a buffer of CSS size times devicePixelRatio (the
 * grid the browser uses to present the element). If the backing store is only
 * CSS-sized, that buffer is an upscale and the metric falls: the pre-fix defect.
 * The returned value is variance(Laplacian) * dpr^2, so the same CSS drawing
 * is comparable across ratios (the discrete 4-neighbour Laplacian shrinks as
 * 1/dpr^2 on a finer grid). The frozen rule is still "ratio 2 is at least 50
 * percent of ratio 1".
 * mode `css-backing` forces the pre-fix store, then measures the snapshot.
 */
type Sharpness = { metric: number; raw: number; dpr: number };

async function sharpness(page: Page, mode: 'physical' | 'css-backing' = 'physical'): Promise<Sharpness> {
  return page.evaluate((kind) => {
    const laplacian = (data: Uint8ClampedArray, w: number, h: number): number => {
      const g = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        g[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
      }
      let sum = 0;
      let sum2 = 0;
      let n = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          const lap = 4 * g[i]! - g[i - 1]! - g[i + 1]! - g[i - w]! - g[i + w]!;
          sum += lap;
          sum2 += lap * lap;
          n++;
        }
      }
      const mean = sum / n;
      return sum2 / n - mean * mean;
    };
    const c = document.getElementById('canvas') as HTMLCanvasElement;
    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.max(1, c.clientWidth);
    const cssH = Math.max(1, c.clientHeight);
    if (kind === 'css-backing') {
      const copy = document.createElement('canvas');
      copy.width = c.width;
      copy.height = c.height;
      copy.getContext('2d')!.drawImage(c, 0, 0);
      c.width = cssW;
      c.height = cssH;
      c.getContext('2d')!.drawImage(copy, 0, 0, cssW, cssH);
    }
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    let data: Uint8ClampedArray;
    if (c.width === w && c.height === h) {
      data = c.getContext('2d')!.getImageData(0, 0, w, h).data;
    } else {
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d')!;
      octx.imageSmoothingEnabled = true;
      octx.drawImage(c, 0, 0, w, h);
      data = octx.getImageData(0, 0, w, h).data;
    }
    const raw = laplacian(data, w, h);
    return { metric: raw * dpr * dpr, raw, dpr };
  }, mode);
}

async function backingSize(page: Page): Promise<{ canvas: { w: number; h: number; cssW: number; cssH: number; dpr: number }; minimap: { w: number; h: number; cssW: number; cssH: number } }> {
  return page.evaluate(() => {
    const c = document.getElementById('canvas') as HTMLCanvasElement;
    const m = document.getElementById('minimap') as HTMLCanvasElement;
    return {
      canvas: { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight, dpr: window.devicePixelRatio },
      minimap: { w: m.width, h: m.height, cssW: m.clientWidth, cssH: m.clientHeight },
    };
  });
}

for (const dsf of [1, 2, 1.5]) {
  test(`[${CHANGE}/AC-2] backing size = CSS size x dpr (${dsf}) for canvas and minimap`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dsf });
    const page = await ctx.newPage();
    await openRoom(page, ROOM);
    await page.evaluate(() => {
      const w = (window as unknown as { __lw: { collab: { ui: { showMinimap: boolean; dirty: boolean } } } }).__lw;
      w.collab.ui.showMinimap = true;
      w.collab.ui.dirty = true;
    });
    await expect(page.locator('#minimap')).toBeVisible();
    const s = await backingSize(page);
    expect(s.canvas.w).toBe(Math.round(s.canvas.cssW * dsf));
    expect(s.canvas.h).toBe(Math.round(s.canvas.cssH * dsf));
    expect(s.minimap.w).toBe(Math.round(s.minimap.cssW * dsf));
    expect(s.minimap.h).toBe(Math.round(s.minimap.cssH * dsf));
    await ctx.close();
  });
}

test(`[${CHANGE}/AC-1] sharpness at dpr 2 is at least 50% of dpr 1 at zoom 100%`, async ({ browser }) => {
  const grab = async (dsf: number, mode: 'physical' | 'css-backing' = 'physical') => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dsf });
    const page = await ctx.newPage();
    await openRoom(page, ROOM);
    await page.evaluate(() => {
      const w = (window as unknown as { __lw: { collab: { ui: { scale: number; dirty: boolean } } } }).__lw;
      w.collab.ui.scale = 1;
      w.collab.ui.dirty = true;
    });
    await page.waitForTimeout(300);
    const v = await sharpness(page, mode);
    await ctx.close();
    return v;
  };
  const at1 = await grab(1);
  const at2 = await grab(2);
  const broken = await grab(2, 'css-backing');
  // frozen starting rule: ratio 2 is at least 50 percent of ratio 1.
  // The css-backing figure must fall below that line (the pre-fix defect).
  const line = (s: Sharpness) => `${s.metric.toFixed(2)} (raw ${s.raw.toFixed(2)})`;
  console.log(
    `AC-1 sharpness (physical px, var*dpr^2): dpr1=${line(at1)} dpr2=${line(at2)} ` +
      `dpr2_css_backing=${line(broken)} threshold=${(0.5 * at1.metric).toFixed(2)}`,
  );
  expect(at2.metric, `dpr2 ${at2.metric} >= 50% of dpr1 ${at1.metric}`).toBeGreaterThanOrEqual(0.5 * at1.metric);
  expect(broken.metric, `css-sized backing at dpr2 ${broken.metric} < 50% of dpr1 ${at1.metric}`).toBeLessThan(
    0.5 * at1.metric,
  );
});

test(`[${CHANGE}/AC-7] sharpness at a fit-to-view-like 137% scale is at least 50% of zoom 100% (dpr 2)`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await openRoom(page, ROOM);
  await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { scale: number; dirty: boolean } } } }).__lw;
    w.collab.ui.scale = 1.37;
    w.collab.ui.dirty = true;
  });
  await page.waitForTimeout(300);
  const at137 = await sharpness(page);
  await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { scale: number; dirty: boolean } } } }).__lw;
    w.collab.ui.scale = 1;
    w.collab.ui.dirty = true;
  });
  await page.waitForTimeout(300);
  const at100 = await sharpness(page);
  console.log(
    `AC-7 sharpness (physical px, var*dpr^2, dpr 2): zoom137=${at137.metric.toFixed(2)} (raw ${at137.raw.toFixed(2)}) ` +
      `zoom100=${at100.metric.toFixed(2)} (raw ${at100.raw.toFixed(2)}) threshold=${(0.5 * at100.metric).toFixed(2)}`,
  );
  expect(at137.metric, `zoom 137% ${at137.metric} >= 50% of zoom 100% ${at100.metric}`).toBeGreaterThanOrEqual(
    0.5 * at100.metric,
  );
  await ctx.close();
});

test(`[${CHANGE}/AC-3] runtime device pixel ratio change redraws at the new resolution`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await openRoom(page, ROOM);
  let s = await backingSize(page);
  expect(s.canvas.w).toBe(Math.round(s.canvas.cssW * 1));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await page.waitForFunction(() => window.devicePixelRatio === 2);
  await page.waitForTimeout(300);
  s = await backingSize(page);
  expect(s.canvas.w).toBe(Math.round(s.canvas.cssW * 2));
  expect(s.canvas.h).toBe(Math.round(s.canvas.cssH * 2));
  await ctx.close();
});

test(`[${CHANGE}/AC-4] window resize follows the new CSS size`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await page.setViewportSize({ width: 900, height: 600 });
  await page.waitForTimeout(300);
  const s = await backingSize(page);
  expect(s.canvas.w).toBe(Math.round(s.canvas.cssW * s.canvas.dpr));
  expect(s.canvas.cssW).toBeLessThan(1280);
});

test(`[${CHANGE}/AC-5] minimap is sharp at dpr 2 and click-to-pan works`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await openRoom(page, ROOM);
  await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { showMinimap: boolean; dirty: boolean } } } }).__lw;
    w.collab.ui.showMinimap = true;
    w.collab.ui.dirty = true;
  });
  await expect(page.locator('#minimap')).toBeVisible();
  const s = await backingSize(page);
  expect(s.minimap.w).toBe(Math.round(s.minimap.cssW * 2));
  const before = await page.evaluate(() => (window as unknown as { __lw: { collab: { ui: { offsetX: number } } } }).__lw.collab.ui.offsetX);
  const mm = await page.locator('#minimap').boundingBox();
  await page.mouse.click(mm!.x + mm!.width * 0.8, mm!.y + mm!.height * 0.5);
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => (window as unknown as { __lw: { collab: { ui: { offsetX: number } } } }).__lw.collab.ui.offsetX);
  expect(after).not.toBe(before);
  await ctx.close();
});

test(`[${CHANGE}/AC-6] click and drag a node at dpr 2 selects and moves it`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await openRoom(page, ROOM);
  const pt = await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; x: number; y: number; width?: number; height?: number }[] }; scale: number; offsetX: number; offsetY: number } } } }).__lw;
    const n = w.collab.ui.spec.nodes[0]!;
    const rect = (document.getElementById('canvas') as HTMLCanvasElement).getBoundingClientRect();
    return {
      x: rect.left + w.collab.ui.offsetX + (n.x + (n.width ?? 180) / 2) * w.collab.ui.scale,
      y: rect.top + w.collab.ui.offsetY + (n.y + (n.height ?? 80) / 2) * w.collab.ui.scale,
    };
  });
  await page.mouse.click(pt.x, pt.y);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __lw: { collab: { ui: { selected: Set<string> } } } }).__lw.collab.ui.selected.size))
    .toBe(1);
  const before = await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; x: number; y: number }[] } } } } }).__lw;
    return { ...w.collab.ui.spec.nodes[0]! };
  });
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  await page.mouse.move(pt.x + 60, pt.y + 40, { steps: 5 });
  await page.mouse.up();
  const after = await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; x: number; y: number }[] } } } } }).__lw;
    return { ...w.collab.ui.spec.nodes[0]! };
  });
  expect(after.x).not.toBe(before.x);
  expect(after.y).not.toBe(before.y);
  await ctx.close();
});

test(`[${CHANGE}/AC-8] wheel zoom moves in discrete steps and snaps to 100%`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  const label = page.locator('#zoom-label');
  // fit-to-view leaves a fractional scale; reset to the 100% step first.
  await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { scale: number; dirty: boolean } } } }).__lw;
    w.collab.ui.scale = 1;
    w.collab.ui.dirty = true;
  });
  await expect(label).toHaveText('100%');
  const box = await page.locator('#canvas').boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, -120);
  await expect(label).toHaveText('125%');
  await page.mouse.wheel(0, -120);
  await expect(label).toHaveText('150%');
  await page.mouse.wheel(0, 120);
  await page.mouse.wheel(0, 120);
  await expect(label).toHaveText('100%'); // 150 -> 125 -> 100 (snap)
  await page.mouse.wheel(0, 120);
  await expect(label).toHaveText('75%');
});

test(`[${CHANGE}/AC-11] Russian labels use the brand fonts (no fallback)`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, `${ROOM}-ru`);
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { title?: string }[] } } } } }).__lw;
    return (w?.collab.ui.spec.nodes[0]?.title ?? '').includes('Сервис');
  });
  await page.waitForFunction(
    () =>
      document.fonts.check('600 16px "lw-plex-sans"', 'Сервис') &&
      document.fonts.check('400 16px "lw-plex-mono"', 'запрос'),
    { timeout: 10_000 },
  );
});

test(`[${CHANGE}/AC-12] no Noto Sans SC request without Chinese text; Chinese text loads slices`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const notoRequests: string[] = [];
  await page.route('**/fonts/noto-sans-sc-*.woff2', (route) => {
    notoRequests.push(route.request().url());
    return route.continue();
  });
  await openRoom(page, ROOM);
  // Deterministic settle: canvas synced, fonts finished loading, and at
  // least two animation frames drawn with the settled font set. Only then
  // is "no Noto request" a stable assertion for an English-only room.
  await page.waitForFunction(
    () => (window as unknown as { __lwCanvasSynced?: boolean }).__lwCanvasSynced === true,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  expect(notoRequests).toHaveLength(0);

  // A room whose labels contain Chinese loads the Noto slices on demand.
  await openRoom(page, `${ROOM}-zh`);
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: { title?: string }[] } } } } }).__lw;
    return (w?.collab.ui.spec.nodes[0]?.title ?? '').includes('云');
  });
  await page.waitForFunction(() => document.fonts.check('400 16px "lw-noto-sc"', '云'), { timeout: 10_000 });
  await page.waitForTimeout(500);
  expect(notoRequests.length).toBeGreaterThan(0);
});
