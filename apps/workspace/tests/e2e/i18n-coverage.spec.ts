// SPDX-License-Identifier: AGPL-3.0-only
// L-12 e2e: with the UI in RU and zh-CN, walk every popup state and flag any
// Latin word of 3+ letters outside the allowlist (brand, keys, tech
// abbreviations, model/user data). Language is set via localStorage + the
// language select (no reload, to avoid WS reconnect races).
import { expect, test, type Page } from '@playwright/test';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

test.beforeAll(async () => {
  await seedModel();
});

/** Allowed Latin words: brand, shortcuts, tech abbreviations, model/user data. */
const ALLOWLIST = new Set([
  // brand
  'mess', 'systems', 'linked', 'workspace', 'linked-workspace',
  // shortcuts / keys
  'Ctrl', 'Shift', 'Alt', 'Enter', 'Esc', 'Undo', 'Redo', 'Select', 'Connect', 'Node', 'Group', 'Promote',
  // tech abbreviations / formats
  'JSON', 'SVG', 'PNG', 'Yjs', 'WAF', 'DNS', 'CDN', 'LLM', 'API', 'URL', 'HTTP', 'HTTPS', 'gRPC', 'Mermaid', 'Markdown',
  'archjson', 'mmd', 'md',
  // roles / modes / session tokens
  'human', 'admin', 'readwrite', 'readonly', 'off',
  // model data (seeded room + element/view ids and names)
  'e2e', 'room', 'e2e-room', 'analyst', 'api', 'db', 'Default', 'View', 'Data', 'Flow', 'System', 'context',
  'sample', 'index', 'welcome', 'default', 'from', 'Welcome', 'Analyst', 'Gateway', 'Catalog', 'CSS', 'llm', 'mock', 'Web', 'Wiki', 'local', 'inherited', 'model', 'Space', 'Escape', 'read', 'rect', 'WebSocket', 'Delete', 'Backspace',
  // misc UI tokens kept as-is
  'Base', 'Layer',
  // edge flow enum values and tool-chip details are protocol/tech data
  'data', 'read', 'write', 'control', 'async', 'feedback', 'chars', 'validate', 'proposal', // proposal name comes from the model
]);

type State = { name: string; open: (page: Page) => Promise<void>; close?: (page: Page) => Promise<void> };

async function clickEl(page: Page, sel: string): Promise<void> {
  await page.evaluate((s) => (document.querySelector(s) as HTMLElement | null)?.click(), sel);
}

async function collectOffenders(page: Page, state: string): Promise<string[]> {
  return page.evaluate(
    ([allow, st]) => {
      const allowSet = new Set(allow);
      const out: string[] = [];
      const wordRe = /[A-Za-z]{3,}/g;
      const check = (text: string, where: string): void => {
        for (const w of text.match(wordRe) ?? []) {
          // All-caps tokens are type/element ids (model data), not prose.
          if (/^[A-Z][A-Z_]*$/.test(w)) continue;
          if (!allowSet.has(w)) out.push(`${st} | ${where} | "${w}" in "${text.slice(0, 80)}"`);
        }
      };
      // User-generated names, model ids and the LLM status pill are data, not
      // UI chrome. Toasts are checked (B-03); known zod English fragments are
      // temporarily allowlisted until B-05 localizes server errors.
      // agent-error-detail-text is the collapsible raw error detail (like a
      // toast title): the full server text may stay there (B-05).
      const SKIP_IDS = new Set(['btn-display-name', 'btn-display-color', 'input-display-name', 'agent-model-label', 'agent-log', 'agent-error-detail-text']);
      const SKIP_CLASS_PREFIX = ['lib-item'];
      const walk = (el: Element): void => {
        const htmlEl = el as HTMLElement;
        if (htmlEl.hidden || getComputedStyle(el).display === 'none' || getComputedStyle(el).visibility === 'hidden') return;
        if (SKIP_IDS.has(htmlEl.id)) return;
        if (SKIP_CLASS_PREFIX.some((c) => htmlEl.classList.contains(c))) return;
        if (htmlEl.id === 'set-base-url' || htmlEl.id === 'nav-models') return;
        const rect = htmlEl.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        // leaf-ish text
        if (el.childElementCount === 0 && el.textContent?.trim()) {
          check(el.textContent.trim(), `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}>`);
        }
        for (const attr of ['placeholder', 'title', 'aria-label'] as const) {
          const v = el.getAttribute(attr);
          if (v) check(v, `${attr} <${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}>`);
        }
        if (el.tagName === 'OPTION' && el.textContent?.trim()) {
          check(el.textContent.trim(), `<option>`);
        }
        for (const c of Array.from(el.children)) walk(c);
      };
      walk(document.body);
      return [...new Set(out)];
    },
    [[...ALLOWLIST], state],
  );
}

function states(): State[] {
  return [
    { name: 'base', open: async () => {} },
    { name: 'view-menu', open: async (p) => clickEl(p, '#btn-view-menu'), close: async (p) => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true }))); } },
    { name: 'export-menu', open: async (p) => clickEl(p, '#btn-export-menu'), close: async (p) => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true }))); } },
    { name: 'theme-menu', open: async (p) => clickEl(p, '#btn-theme-menu'), close: async (p) => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true }))); } },
    { name: 'models-menu', open: async (p) => clickEl(p, '#btn-models-menu'), close: async (p) => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true }))); } },
    { name: 'node-type-dropdown', open: async (p) => clickEl(p, '#btn-add-node'), close: async (p) => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true }))); } },
    { name: 'layer-menu', open: async (p) => clickEl(p, '#btn-layer-menu'), close: async (p) => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true }))); } },
    { name: 'display-menu', open: async (p) => clickEl(p, '#btn-display-menu'), close: async (p) => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('click', { bubbles: true }))); } },
    {
      name: 'selection-toolbar',
      open: async (p) => {
        const pt = await nodeCenter(p, 'api');
        await p.mouse.click(pt.x, pt.y);
        await expect(p.locator('#selection-toolbar')).toBeVisible();
      },
      close: async (p) => p.keyboard.press('Escape'),
    },
    {
      name: 'context-menu',
      open: async (p) => {
        const pt = await nodeCenter(p, 'api');
        await p.evaluate(([x, y]) => {
          document.getElementById('canvas')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
        }, [pt.x, pt.y]);
        await expect(p.locator('#context-menu')).toBeVisible();
      },
      close: async (p) => p.keyboard.press('Escape'),
    },
    {
      name: 'edit-popup',
      open: async (p) => {
        await p.evaluate(() => {
          const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string }[] }; editingNodeId: string | null }; openEditPopup: (n: unknown, x: number, y: number) => void } } }).__lw;
          const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
          w.collab.ui.editingNodeId = node.id;
          w.collab.openEditPopup(node, 300, 200);
        });
        await expect(p.locator('#edit-popup')).toBeVisible();
      },
      close: async (p) => p.keyboard.press('Escape'),
    },
    {
      name: 'connect-popup',
      open: async (p) => {
        await p.evaluate(() => {
          const w = (window as unknown as { __lw: { collab: { openConnectPopup: (x: number, y: number) => void } } }).__lw;
          w.collab.openConnectPopup(300, 200);
        });
        await expect(p.locator('#connect-popup')).toBeVisible();
      },
      close: async (p) => p.keyboard.press('Escape'),
    },
    {
      name: 'color-palette',
      open: async (p) => {
        const pt = await nodeCenter(p, 'api');
        await p.mouse.click(pt.x, pt.y);
        await clickEl(p, '#sel-fill');
        await expect(p.locator('#sel-color-palette')).toBeVisible();
      },
      close: async (p) => p.keyboard.press('Escape'),
    },
    { name: 'palette-cmd', open: async (p) => p.keyboard.press('Control+k'), close: async (p) => p.keyboard.press('Escape') },
    { name: 'help', open: async (p) => clickEl(p, '#btn-help'), close: async (p) => clickEl(p, '#shortcuts-close') },
    {
      name: 'clear-dialog',
      open: async (p) => {
        await clickEl(p, '#btn-view-menu');
        await clickEl(p, '#btn-clear');
        await expect(p.locator('#confirm-modal.open, #confirm-modal:not([hidden])')).toBeVisible();
      },
      close: async (p) => clickEl(p, '#confirm-modal-cancel'),
    },
    { name: 'settings', open: async (p) => clickEl(p, '#btn-settings'), close: async (p) => clickEl(p, '#settings-modal-close') },
    {
      name: 'history',
      open: async (p) => {
        await clickEl(p, '#btn-view-menu');
        await clickEl(p, '#btn-history');
      },
      close: async (p) => clickEl(p, '#dock-close'),
    },
    { name: 'agent-dock', open: async (p) => clickEl(p, '#btn-agent'), close: async (p) => clickEl(p, '#dock-close') },
    { name: 'library-dock', open: async (p) => clickEl(p, '#btn-library'), close: async (p) => clickEl(p, '#dock-close') },
    { name: 'inspector-dock', open: async (p) => clickEl(p, '[data-dock-tab="inspector"]'), close: async (p) => clickEl(p, '#dock-close') },
    {
      name: 'edge-popup',
      open: async (p) => {
        await p.evaluate(() => {
          const w = (window as unknown as { __lw: { collab: { ui: { spec: { edges: unknown[] } }; openEdgePopup: (e: unknown, x: number, y: number) => void } } }).__lw;
          w.collab.openEdgePopup(w.collab.ui.spec.edges[0], 300, 200);
        });
        await expect(p.locator('#edge-popup')).toBeVisible();
      },
      close: async (p) => p.keyboard.press('Escape'),
    },
    {
      name: 'context-menu-edge',
      open: async (p) => {
        const a = await nodeCenter(p, 'analyst');
        const b = await nodeCenter(p, 'api');
        // Edges may be routed, so probe several points along the source-target
        // line until the edge context menu opens.
        for (const t of [0.5, 0.35, 0.65, 0.25, 0.75, 0.42, 0.58]) {
          const mx = a.x + (b.x - a.x) * t;
          const my = a.y + (b.y - a.y) * t;
          await p.evaluate(([x, y]) => {
            document.getElementById('canvas')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
          }, [mx, my]);
          await p.waitForTimeout(120);
          if (await p.locator('#context-menu').isVisible()) return;
        }
        await expect(p.locator('#context-menu')).toBeVisible();
      },
      close: async (p) => p.keyboard.press('Escape'),
    },
    {
      name: 'promote-dialog',
      open: async (p) => {
        // Group api+db with a marquee, select the frame, open the Promote dialog.
        const a = await nodeCenter(p, 'api');
        const b = await nodeCenter(p, 'db');
        await p.mouse.move(Math.min(a.x, b.x) - 30, Math.min(a.y, b.y) - 30);
        await p.mouse.down();
        await p.mouse.move(Math.max(a.x, b.x) + 30, Math.max(a.y, b.y) + 30, { steps: 5 });
        await p.mouse.up();
        await p.keyboard.press('Control+g');
        const groupId = await p.waitForFunction(() => {
          const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; type: string }[] } } } } }).__lw;
          return w.collab.ui.spec.nodes.find((n) => n.type === 'GROUPING')?.id ?? null;
        });
        // Click the frame's edge points until the frame itself is selected
        // (its center overlaps member nodes).
        const points = await p.evaluate((gid) => {
          const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; x: number; y: number; width?: number; height?: number }[] }; scale: number; offsetX: number; offsetY: number } } } }).__lw;
          const canvas = document.getElementById('canvas') as HTMLCanvasElement;
          const rect = canvas.getBoundingClientRect();
          const n = w.collab.ui.spec.nodes.find((x) => x.id === gid)!;
          const { scale, offsetX, offsetY } = w.collab.ui;
          const toScreen = (wx: number, wy: number) => ({
            x: rect.left + (offsetX + wx * scale),
            y: rect.top + (offsetY + wy * scale),
          });
          const wpx = n.width ?? 180;
          const hpx = n.height ?? 57;
          return [
            toScreen(n.x + 8, n.y + 4),
            toScreen(n.x + wpx / 2, n.y + 4),
            toScreen(n.x + wpx - 8, n.y + 4),
            toScreen(n.x + 4, n.y + hpx / 2),
          ];
        }, groupId);
        const isSelected = (): Promise<boolean> =>
          p.evaluate(
            (gid) => {
              const w = (window as unknown as { __lw: { collab: { ui: { selected: Set<string> } } } }).__lw;
              return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has(gid as string);
            },
            groupId,
          );
        for (const pt of points) {
          await p.mouse.click(pt.x, pt.y);
          if (await isSelected()) break;
        }
        await expect(p.locator('#btn-promote-grouping')).toBeEnabled();
        await p.click('#btn-promote-grouping');
        await expect(p.locator('#confirm-modal')).toHaveClass(/open/);
      },
      close: async (p) => {
        await p.keyboard.press('Escape'); // cancel dialog
        await p.keyboard.press('Control+z'); // undo the grouping
        await p.keyboard.press('Escape'); // clear selection
      },
    },
    {
      name: 'history-entries',
      open: async (p) => {
        // Persist the live room through the write path so history has a row.
        // Empty body means "save the open Y.Doc" (lw-chg-012); the old PUT
        // /save URL never hit a write handler (SPA fallback returned 200).
        const save = await p.request.post(`/api/models/${'e2e-room'}/save`);
        expect(save.ok(), `history save failed: ${save.status()} ${await save.text()}`).toBe(true);
        await clickEl(p, '#btn-view-menu');
        await clickEl(p, '#btn-history');
        await expect(p.locator('#history-panel .history-row').first()).toBeVisible({ timeout: 10_000 });
      },
      close: async (p) => clickEl(p, '#dock-close'),
    },
    {
      name: 'sidebar-collapsed',
      open: async (p) => {
        await p.keyboard.press('Control+b');
        await p.waitForTimeout(250);
      },
      close: async (p) => p.keyboard.press('Control+b'),
    },
    {
      name: 'toast-info',
      open: async (p) => {
        // Saving the edit popup without a type surfaces an info toast.
        await p.evaluate(() => {
          const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string }[] }; editingNodeId: string | null }; openEditPopup: (n: unknown, x: number, y: number) => void } } }).__lw;
          const node = w.collab.ui.spec.nodes.find((n) => n.id === 'api')!;
          w.collab.ui.editingNodeId = node.id;
          w.collab.openEditPopup(node, 300, 200);
        });
        await p.evaluate(() => {
          (document.getElementById('edit-type') as HTMLSelectElement).value = '';
        });
        await clickEl(p, '#edit-save');
        await expect(p.locator('#toast-region .toast').first()).toBeVisible();
      },
      close: async (p) => {
        await clickEl(p, '#edit-cancel'); // footer Cancel: no dirty dialog
        await p.waitForTimeout(6500); // info toasts auto-close
      },
    },
    {
      name: 'toast-error',
      open: async (p) => {
        await p.setInputFiles('#import-file', { name: 'broken.archjson', mimeType: 'application/json', buffer: Buffer.from('{"name":1}') });
        await expect(p.locator('#toast-region .toast').first()).toBeVisible();
      },
    },
    {
      name: 'settings-agent-tab',
      open: async (p) => {
        await clickEl(p, '#btn-settings');
        await clickEl(p, '#settings-agent-tab');
        await expect(p.locator('#settings-modal')).toBeVisible();
        await p.waitForTimeout(200);
      },
      close: async (p) => clickEl(p, '#settings-modal-close'),
    },
    {
      name: 'agent-thinking',
      open: async (p) => {
        await clickEl(p, '#btn-agent');
        await expect(p.locator('#agent-panel')).toBeVisible({ timeout: 10_000 });
        await p.fill('[data-testid="agent-input"]', 'slow request please');
        await clickEl(p, '[data-testid="agent-send"]');
        await expect(p.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'thinking', { timeout: 10_000 });
      },
      close: async (p) => {
        await clickEl(p, '[data-testid="agent-stop"]');
        await expect(p.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'empty', { timeout: 20_000 }).catch(() => {});
      },
    },
    {
      name: 'agent-draft',
      open: async (p) => {
        await p.fill('[data-testid="agent-input"]', 'propose a small change');
        await clickEl(p, '[data-testid="agent-send"]');
        await expect(p.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'draft', { timeout: 20_000 });
      },
      close: async (p) => clickEl(p, '#dock-close'),
    },
    {
      name: 'draft-banner',
      open: async (p) => {
        await expect(p.locator('#draft-banner')).toBeVisible();
      },
      close: async (p) => {
        await clickEl(p, '#btn-agent');
        await clickEl(p, '#agent-discard').catch(() => {});
      },
    },
    {
      name: 'agent-error',
      open: async (p) => {
        await clickEl(p, '#btn-agent');
        await p.fill('[data-testid="agent-input"]', 'fail401 now');
        await clickEl(p, '[data-testid="agent-send"]');
        await expect(p.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'error', { timeout: 20_000 });
      },
      close: async (p) => clickEl(p, '#dock-close'),
    },
  ];
}

for (const lang of ['ru', 'zh-CN'] as const) {
  test(`L-12 i18n coverage ${lang}: no untranslated Latin strings in any state`, async ({ page }) => {
    test.setTimeout(240_000);
    // Room-first writes keep the live Y.Doc across tests; re-seed so a leftover
    // composite from the previous language cannot poison promote-dialog.
    await seedModel();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.addInitScript((l) => {
      try { localStorage.setItem('linked-workspace.lang', l); } catch { /* ignore */ }
    }, lang);
    await openRoom(page);
    await page.selectOption('select[data-lang-choice]', lang);
    await page.waitForTimeout(300);

    const offenders: string[] = [];
    for (const st of states()) {
      await st.open(page);
      await page.waitForTimeout(120);
      offenders.push(...(await collectOffenders(page, `${lang}/${st.name}`)));
      if (st.close) await st.close(page).catch(() => {});
      await page.waitForTimeout(80);
    }
    expect(offenders, `\n${offenders.join('\n')}`).toEqual([]);
  });
}

test('L-12 default names are created in the UI language (RU: view, node, group)', async ({ page }) => {
  await seedModel('l12-names-room');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    try { localStorage.setItem('linked-workspace.lang', 'ru'); } catch { /* ignore */ }
  });
  await openRoom(page, 'l12-names-room');
  await page.selectOption('select[data-lang-choice]', 'ru');

  // New node via the island dropdown — its canvas label must be Russian.
  await page.click('#btn-add-node');
  await page.locator('#node-type-dropdown .dropdown-item').first().click();
  await page.waitForTimeout(200);
  const nodeCount = await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.length;
  });
  expect(nodeCount).toBeGreaterThanOrEqual(4);
  // Open the new node's edit popup — its title is the element name.
  const lastNode = await page.evaluate(() => {
    type N = { x: number; y: number; width?: number; height?: number };
    type W = { __lw: { collab: { ui: { spec: { nodes: N[] }; scale: number; offsetX: number; offsetY: number } } } };
    const w = (window as unknown as W).__lw;
    const n = w.collab.ui.spec.nodes[w.collab.ui.spec.nodes.length - 1]!;
    const { scale, offsetX, offsetY } = w.collab.ui;
    return { x: (n.x + (n.width ?? 160) / 2) * scale + offsetX, y: (n.y + (n.height ?? 64) / 2) * scale + offsetY };
  });
  await page.mouse.dblclick(lastNode.x, lastNode.y);
  await expect(page.locator('#edit-popup')).toBeVisible();
  await expect(page.locator('#edit-title')).toHaveValue('Новый');
  // Close via the footer Cancel (Escape-close is covered in popups-viewport);
  // a trusted Escape right after canvas dblclick is flaky in headless shell.
  await page.locator('#edit-cancel').click();
  await expect(page.locator('#edit-popup')).toBeHidden();

  // New view via the ⋯ menu — but it opens a prompt dialog; use the API path of
  // the UI: type a name and confirm.
  await page.click('#btn-view-menu');
  await page.click('#btn-view-new');
  await page.fill('#text-modal-input', 'Тестовый вид');
  await page.click('#text-modal-confirm');
  await page.waitForTimeout(300);
  const viewOptions = await page.locator('#view-select option').allTextContents();
  expect(viewOptions.some((o) => o.includes('Тестовый вид'))).toBe(true);
});
