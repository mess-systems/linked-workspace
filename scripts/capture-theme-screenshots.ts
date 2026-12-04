#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Capture light/dark screenshots for docs/screenshots.
 * Expects the workspace on http://127.0.0.1:8080 (demo target).
 *
 * Tip: make archjson fixtures read-only while capturing so LevelDB autosave
 * cannot clobber them, and use a fresh PERSISTENCE_DIR.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = join(import.meta.dir, '..', 'docs/screenshots');
mkdirSync(outDir, { recursive: true });

async function shot(theme: 'light' | 'dark', hash: string, filename: string): Promise<void> {
  const port = 9300 + Math.floor(Math.random() * 200);
  const udir = `/tmp/lw-chrome-${theme}-${Date.now()}`;
  mkdirSync(udir, { recursive: true });
  const chrome = spawn(
    'chromium',
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${udir}`,
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  await Bun.sleep(900);
  const list = (await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())) as Array<{
    type: string;
    webSocketDebuggerUrl: string;
  }>;
  const page = list.find((t) => t.type === 'page') || list[0];
  if (!page) throw new Error('no chrome page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise<void>((res, rej) => {
    ws.onopen = () => res();
    ws.onerror = (e) => rej(e);
  });
  let id = 0;
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<any>((resolve, reject) => {
      const mid = ++id;
      const onMsg = (ev: MessageEvent) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id === mid) {
          ws.removeEventListener('message', onMsg);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg);
        }
      };
      ws.addEventListener('message', onMsg);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  await send('Page.enable');
  await send('Runtime.enable');

  await send('Page.navigate', { url: 'http://127.0.0.1:8080/' });
  await Bun.sleep(800);
  await send('Runtime.evaluate', {
    expression: `localStorage.setItem('linked-workspace.theme', ${JSON.stringify(theme)});`,
  });
  await send('Page.navigate', { url: `http://127.0.0.1:8080/${hash}` });
  await Bun.sleep(2000);
  // Force theme after navigation (boot script + canvas sync)
  await send('Runtime.evaluate', {
    expression: `(() => {
      const v = ${JSON.stringify(theme)};
      localStorage.setItem('linked-workspace.theme', v);
      document.documentElement.setAttribute('data-theme', v);
      document.querySelectorAll('[data-theme-choice]').forEach((b) => {
        b.setAttribute('aria-pressed', b.getAttribute('data-theme-choice') === v ? 'true' : 'false');
      });
      window.dispatchEvent(new CustomEvent('linked-workspace:theme-changed', { detail: { choice: v } }));
    })()`,
  });
  await Bun.sleep(600);

  const parts = hash.replace(/^#/, '').split('/');
  if (parts[0] === 'model' && parts[2]) {
    await send('Runtime.evaluate', {
      expression: `(() => {
        const sel = document.getElementById('view-select');
        if (!(sel instanceof HTMLSelectElement)) return;
        sel.value = ${JSON.stringify(parts[2])};
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      })()`,
    });
    await Bun.sleep(1500);
  }

  const shotMsg = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, filename), Buffer.from(shotMsg.result.data, 'base64'));
  console.log('wrote', filename);
  ws.close();
  chrome.kill('SIGKILL');
}

await shot('light', '#page/index', 'welcome-light.png');
await shot('dark', '#page/index', 'welcome-dark.png');
await shot('light', '#model/mess-systems/system-context', 'canvas-light.png');
await shot('dark', '#model/mess-systems/system-context', 'canvas-dark.png');
await shot('light', '#page/overview', 'wiki-light.png');
await shot('dark', '#page/overview', 'wiki-dark.png');
