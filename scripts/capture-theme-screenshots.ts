#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Capture the README screenshot set into docs/screenshots/.
 *
 * Starts a throwaway workspace from tools/fixtures/workspace, drives the UI
 * with Playwright (1440x900, device scale 2, English), and writes
 * welcome / canvas / editing / wiki / export / review for light and dark.
 *
 * Usage: bun run screenshots
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { createProposal, modelRevision } from '../apps/workspace/src/workspace/proposals.ts';

const ROOT = join(import.meta.dir, '..');
const OUT = join(ROOT, 'docs', 'screenshots');
const MODEL = 'mess-systems';
const VIEW = 'system-context';
const WIDTH = 1440;
const HEIGHT = 900;
const SCALE = 2;

const WIKI_INDEX = `# Welcome

This is the demo architecture workspace for the fictional company **mess.systems**.

- Edit this page and save it
- Link to another page: [[Overview]]
- Embed a diagram view: ![[mess-systems:system-context]]
- Reference an element: [[el:workspace_app]]

In a code span the same tokens stay literal: \`[[Page Name]]\`, \`![[model-id:view-id]]\`, \`[[el:element-id]]\`.

Open **mess-systems** under Models to edit the live canvas.
`;

type Theme = 'light' | 'dark';

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      if (!addr || typeof addr === 'string') {
        s.close();
        reject(new Error('no port'));
        return;
      }
      const port = addr.port;
      s.close(() => resolve(port));
    });
  });
}

async function waitReady(port: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/ready`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await Bun.sleep(100);
  }
  throw new Error('workspace server not ready');
}

function stopProcessTree(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    const pid = child.pid;
    const signal = (sig: NodeJS.Signals) => {
      if (pid === undefined) return;
      try {
        process.kill(-pid, sig);
      } catch {
        try {
          child.kill(sig);
        } catch {
          // gone
        }
      }
    };
    signal('SIGTERM');
    const t = setTimeout(() => {
      signal('SIGKILL');
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

async function applyTheme(page: Page, theme: Theme): Promise<void> {
  await page.evaluate((v) => {
    localStorage.setItem('linked-workspace.theme', v);
    localStorage.setItem('linked-workspace.lang', 'en');
    document.documentElement.setAttribute('data-theme', v);
    document.querySelectorAll('[data-theme-choice]').forEach((b) => {
      b.setAttribute('aria-pressed', b.getAttribute('data-theme-choice') === v ? 'true' : 'false');
    });
    window.dispatchEvent(new CustomEvent('linked-workspace:theme-changed', { detail: { choice: v } }));
  }, theme);
  await page.waitForTimeout(200);
}

async function openModel(page: Page, base: string): Promise<void> {
  // Full reload so the SPA boots on the model route (hash-only goto is unreliable).
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(
    ({ model, view }) => {
      location.hash = `#model/${model}/${view}`;
    },
    { model: MODEL, view: VIEW },
  );
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 20_000 });
  await page.waitForFunction(
    () => document.getElementById('collab-status')?.classList.contains('connected'),
    undefined,
    { timeout: 30_000 },
  );
  // Default view in the demo model has no nodes; select system-context first.
  await page.evaluate((viewId) => {
    const sel = document.getElementById('view-select');
    if (!(sel instanceof HTMLSelectElement)) return;
    if (sel.value === viewId) return;
    sel.value = viewId;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }, VIEW);
  await page.waitForFunction(
    (viewId) => {
      const w = (window as unknown as {
        __lw?: { collab: { ui: { activeViewId: string; spec: { nodes: unknown[] } } } };
      }).__lw;
      return w?.collab.ui.activeViewId === viewId && (w.collab.ui.spec.nodes.length ?? 0) >= 3;
    },
    VIEW,
    { timeout: 30_000 },
  );
}

async function nodeCenter(page: Page, nodeId: string): Promise<{ x: number; y: number }> {
  return page.evaluate((id) => {
    const w = (window as unknown as {
      __lw: {
        collab: {
          ui: {
            spec: { nodes: { id: string; x: number; y: number; width?: number; height?: number }[] };
            scale: number;
            offsetX: number;
            offsetY: number;
          };
        };
      };
    }).__lw;
    const canvas = document.getElementById('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const n = w.collab.ui.spec.nodes.find((x) => x.id === id)!;
    const bw = n.x + (n.width ?? 180) / 2;
    const bh = n.y + (n.height ?? 57) / 2;
    return {
      x: rect.left + w.collab.ui.offsetX + bw * w.collab.ui.scale,
      y: rect.top + w.collab.ui.offsetY + bh * w.collab.ui.scale,
    };
  }, nodeId);
}

async function seedReviewProposal(archjsonDir: string): Promise<void> {
  const revision = await modelRevision(archjsonDir, MODEL);
  if (!revision) throw new Error(`no revision for ${MODEL}`);
  await createProposal(archjsonDir, {
    modelId: MODEL,
    baseRevision: revision,
    operations: [
      {
        op: 'update_element',
        ref: 'workspace_app',
        set: { documentation: 'Workspace UI for the architecture model' },
      },
    ],
    provenance: {
      principal: { kind: 'agent', id: 'screenshot-bot' },
      client: { name: 'screenshot-capture', version: '1.0' },
      transport: 'http',
      createdAt: new Date().toISOString(),
      source: { kind: 'agent' },
      reason: 'Document the app for the README gallery',
    },
    status: 'pending',
  });
}

async function shot(page: Page, name: string): Promise<void> {
  const path = join(OUT, name);
  await page.screenshot({ path, type: 'png' });
  console.log('wrote', name);
}

async function captureTheme(page: Page, base: string, theme: Theme): Promise<void> {
  const suffix = `-${theme}.png`;

  // welcome
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    location.hash = '#page/index';
  });
  await page.waitForSelector('#page-preview', { timeout: 15_000 });
  await applyTheme(page, theme);
  await page.waitForSelector('#page-preview code', { timeout: 10_000 });
  await shot(page, `welcome${suffix}`);

  // canvas: model + auto layout + fit
  await openModel(page, base);
  await applyTheme(page, theme);
  await page.click('#btn-auto-layout');
  await page.waitForTimeout(800);
  await page.click('#btn-fit');
  await page.waitForTimeout(400);
  await shot(page, `canvas${suffix}`);

  // editing: select a node, open inspector dock (top-bar icons visible)
  const pt = await nodeCenter(page, 'workspace_app');
  await page.mouse.click(pt.x, pt.y);
  await page.click('#btn-agent');
  await page.locator('[data-dock-tab="inspector"]').click();
  await page.waitForSelector('#inspector-panel.active', { timeout: 10_000 });
  await page.waitForTimeout(300);
  await shot(page, `editing${suffix}`);

  // wiki (same welcome page content with code links)
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    location.hash = '#page/index';
  });
  await page.waitForSelector('#page-preview code', { timeout: 15_000 });
  await applyTheme(page, theme);
  await shot(page, `wiki${suffix}`);

  // export menu open on the canvas
  await openModel(page, base);
  await applyTheme(page, theme);
  await page.click('#btn-export-menu');
  await page.waitForSelector('#export-menu:not([hidden])', { timeout: 5_000 });
  await page.waitForTimeout(200);
  await shot(page, `export${suffix}`);
  await page.keyboard.press('Escape');

  // review: open proposals panel with a pending proposal
  await page.click('#btn-proposals');
  await page.waitForSelector('#proposals-panel.active', { timeout: 10_000 });
  const item = page.locator('.proposal-list-item').first();
  if (await item.count()) {
    await item.click();
    await page.waitForSelector('[data-testid="proposal-detail"]', { timeout: 10_000 });
  }
  await page.waitForTimeout(300);
  await shot(page, `review${suffix}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });

  const dataRoot = mkdtempSync(join(tmpdir(), 'lw-shots-'));
  const dataDir = join(dataRoot, 'workspace');
  cpSync(join(ROOT, 'tools', 'fixtures', 'workspace'), dataDir, { recursive: true });
  writeFileSync(join(dataDir, 'pages', 'index.md'), WIKI_INDEX, 'utf8');

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['apps/workspace/src/main.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      PERSISTENCE_DIR: join(dataRoot, 'yjs'),
      AUTH_MODE: 'no-auth',
      LW_TEST_HOOK: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const errChunks: Buffer[] = [];
  child.stderr?.on('data', (c: Buffer) => errChunks.push(c));
  child.stdout?.on('data', () => undefined);

  const browser = await chromium.launch({ headless: true });
  try {
    try {
      await waitReady(port);
    } catch (e) {
      const detail = Buffer.concat(errChunks).toString('utf8');
      throw new Error(`${e instanceof Error ? e.message : e}\n${detail}`);
    }

    await seedReviewProposal(join(dataDir, 'archjson'));

    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: SCALE,
      locale: 'en-US',
    });
    const page = await context.newPage();
    await page.goto(`${base}/`);
    await page.evaluate(() => {
      localStorage.setItem('linked-workspace.lang', 'en');
    });

    for (const theme of ['light', 'dark'] as const) {
      await captureTheme(page, base, theme);
    }
    await context.close();
  } finally {
    await browser.close();
    await stopProcessTree(child);
    rmSync(dataRoot, { recursive: true, force: true });
  }
}

await main();
