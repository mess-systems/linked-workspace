// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-001-inspector (LW-FR-EDT-006, LW-UI-004): the inspector writes the
 * selected element or relation, then the saved model matches.
 */
import { expect, test, type Page } from '@playwright/test';
import { ARCH_ELEMENT_SEMANTICS } from '@linked-workspace/arch-core';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

const CHANGE = 'lw-chg-001-inspector';

type Project = {
  elements: {
    id: string;
    name: string;
    type: string;
    description?: string;
    documentation?: string;
    tags?: string[];
    properties?: Record<string, string>;
  }[];
  relations: { id: string; label?: string; properties?: Record<string, string> }[];
};

async function boot(page: Page, room: string): Promise<void> {
  await seedModel(room);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, room);
}

async function openInspector(page: Page): Promise<void> {
  // The dock is closed until a visible control opens it. Agent is on the top bar.
  await page.click('#btn-agent');
  await page.locator('[data-dock-tab="inspector"]').click();
  await expect(page.locator('#inspector-panel')).toHaveClass(/active/);
}

async function selectNode(page: Page, nodeId: string): Promise<void> {
  const pt = await nodeCenter(page, nodeId);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(
    (id) => {
      const w = (window as unknown as { __lw: { collab: { ui: { selected: Set<string> } } } }).__lw;
      return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has(id);
    },
    nodeId,
  );
}

async function selectEdge(page: Page, edgeId: string): Promise<void> {
  const pt = await page.evaluate((id) => {
    const w = (window as unknown as {
      __lw: {
        collab: {
          ui: {
            spec: {
              nodes: { id: string; x: number; y: number; width?: number; height?: number }[];
              edges: { id: string; source: string; target: string }[];
            };
            scale: number;
            offsetX: number;
            offsetY: number;
          };
        };
      };
    }).__lw;
    const canvas = document.getElementById('canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const edge = w.collab.ui.spec.edges.find((e) => e.id === id)!;
    const src = w.collab.ui.spec.nodes.find((n) => n.id === edge.source)!;
    const tgt = w.collab.ui.spec.nodes.find((n) => n.id === edge.target)!;
    const { scale, offsetX, offsetY } = w.collab.ui;
    const center = (n: { x: number; y: number; width?: number; height?: number }) => ({
      x: offsetX + (n.x + (n.width ?? 180) / 2) * scale,
      y: offsetY + (n.y + (n.height ?? 80) / 2) * scale,
    });
    const a = center(src);
    const b = center(tgt);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;
    const sx = a.x + nx * (((src.width ?? 180) / 2) * scale);
    const sy = a.y + ny * (((src.height ?? 80) / 2) * scale);
    const tx = b.x - nx * (((tgt.width ?? 180) / 2) * scale);
    const ty = b.y - ny * (((tgt.height ?? 80) / 2) * scale);
    const midX = (sx + tx) / 2;
    const midY = (sy + ty) / 2;
    const bend = 40 * scale;
    const cx = midX - ny * bend;
    const cy = midY + nx * bend;
    return {
      x: rect.left + 0.25 * sx + 0.5 * cx + 0.25 * tx,
      y: rect.top + 0.25 * sy + 0.5 * cy + 0.25 * ty,
    };
  }, edgeId);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(
    (id) => {
      const w = (window as unknown as { __lw: { collab: { ui: { selected: Set<string> } } } }).__lw;
      return w.collab.ui.selected.size === 1 && w.collab.ui.selected.has(id);
    },
    edgeId,
  );
}

async function shiftClick(page: Page, x: number, y: number): Promise<void> {
  await page.keyboard.down('Shift');
  await page.mouse.click(x, y);
  await page.keyboard.up('Shift');
}

async function commit(page: Page, selector: string, value: string): Promise<void> {
  const field = page.locator(selector);
  await field.fill(value);
  await field.blur();
}

async function saveAndRead(page: Page, room: string): Promise<Project> {
  const pending = page.waitForResponse(
    (r) => r.url().includes(`/api/models/${encodeURIComponent(room)}/save`) && r.request().method() === 'POST' && r.ok(),
  );
  await page.click('#btn-save');
  await pending;
  const res = await page.request.get(`/api/models/${encodeURIComponent(room)}`);
  expect(res.ok()).toBe(true);
  return res.json() as Promise<Project>;
}

async function reloadRoom(page: Page): Promise<void> {
  await page.reload();
  await page.waitForFunction(
    () => {
      const w = (window as unknown as { __lw?: { collab: { ui: { spec: { nodes: unknown[] } } } } }).__lw;
      return (
        w !== undefined &&
        document.getElementById('collab-status')?.classList.contains('connected') === true &&
        (w.collab.ui.spec.nodes.length ?? 0) >= 3
      );
    },
    undefined,
    { timeout: 30_000 },
  );
}

test(`[${CHANGE}/AC-1] rename in the inspector updates the canvas name and the saved element`, async ({ page }) => {
  const room = 'lw-chg-001-ac1';
  await boot(page, room);
  await selectNode(page, 'api');
  await openInspector(page);
  const title = page.locator('#insp-title');
  await expect(title).toBeVisible();
  await expect(title).toHaveValue('API Gateway');
  await commit(page, '#insp-title', 'Payments API');
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; title: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.id === 'api')?.title === 'Payments API';
  });
  const project = await saveAndRead(page, room);
  expect(project.elements.find((e) => e.id === 'api')?.name).toBe('Payments API');
});

test(`[${CHANGE}/AC-1] read-only principal: rename, description and relation rename change nothing`, async ({ page }) => {
  const room = 'lw-chg-001-ac1-ro';
  await boot(page, room);
  await selectNode(page, 'api');
  await openInspector(page);
  await expect(page.locator('#insp-title')).toHaveValue('API Gateway');
  await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { canWrite: boolean } } } }).__lw;
    w.collab.ui.canWrite = false;
    const title = document.getElementById('insp-title') as HTMLInputElement;
    title.value = 'Should Not Stick';
    title.dispatchEvent(new Event('change', { bubbles: true }));
    const desc = document.getElementById('insp-desc') as HTMLTextAreaElement;
    desc.value = 'Should Not Stick';
    desc.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(async () =>
    page.evaluate(() => {
      const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; title: string; subtitle: string }[] } } } } }).__lw;
      const n = w.collab.ui.spec.nodes.find((x) => x.id === 'api');
      return `${n?.title ?? ''}|${n?.subtitle ?? ''}`;
    }),
  ).toBe('API Gateway|');

  await page.evaluate(() => {
    (window as unknown as { __lw: { collab: { ui: { canWrite: boolean } } } }).__lw.collab.ui.canWrite = true;
  });
  await selectEdge(page, 'r1');
  await expect(page.locator('#insp-title')).toHaveValue('HTTPS');
  await page.evaluate(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { canWrite: boolean } } } }).__lw;
    w.collab.ui.canWrite = false;
    const title = document.getElementById('insp-title') as HTMLInputElement;
    title.value = 'Should Not Stick';
    title.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(async () =>
    page.evaluate(() => {
      const w = (window as unknown as { __lw: { collab: { ui: { spec: { edges: { id: string; label?: string }[] } } } } }).__lw;
      return w.collab.ui.spec.edges.find((e) => e.id === 'r1')?.label ?? '';
    }),
  ).toBe('HTTPS');
});

test(`[${CHANGE}/AC-2] relation rename updates the canvas label and the saved relation`, async ({ page }) => {
  const room = 'lw-chg-001-ac2';
  await boot(page, room);
  await selectEdge(page, 'r1');
  await openInspector(page);
  await expect(page.locator('#insp-title')).toHaveValue('HTTPS');
  await commit(page, '#insp-title', 'TLS');
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { edges: { id: string; label?: string }[] } } } } }).__lw;
    return w.collab.ui.spec.edges.find((e) => e.id === 'r1')?.label === 'TLS';
  });
  const project = await saveAndRead(page, room);
  expect(project.relations.find((r) => r.id === 'r1')?.label).toBe('TLS');
});

test(`[${CHANGE}/AC-2] a relation property edit is stored on the saved relation`, async ({ page }) => {
  const room = 'lw-chg-001-ac2-props';
  await boot(page, room);
  await selectEdge(page, 'r1');
  await openInspector(page);
  await commit(page, '#insp-props', 'protocol=https');
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { edges: { id: string; properties?: Record<string, string> }[] } } } } }).__lw;
    return w.collab.ui.spec.edges.find((e) => e.id === 'r1')?.properties?.protocol === 'https';
  });
  const project = await saveAndRead(page, room);
  const rel = project.relations.find((r) => r.id === 'r1');
  expect(rel?.properties?.protocol).toBe('https');
  expect(project.elements.find((e) => e.id === 'api')?.properties?.protocol).toBeUndefined();
});

test(`[${CHANGE}/AC-3] a type outside the catalog is not saved and the reason is shown`, async ({ page }) => {
  const room = 'lw-chg-001-ac3';
  await boot(page, room);
  await selectNode(page, 'api');
  await openInspector(page);
  const options = await page.locator('#insp-type option').evaluateAll((els) => els.map((el) => (el as HTMLOptionElement).value).filter((v) => v.length > 0));
  const catalog = Object.keys(ARCH_ELEMENT_SEMANTICS);
  expect(options.length).toBeGreaterThan(0);
  expect(options.every((v) => catalog.includes(v))).toBe(true);
  expect(options).not.toContain('FAKE_TYPE_XYZ');
  await page.evaluate(() => {
    const sel = document.getElementById('insp-type') as HTMLSelectElement;
    const opt = document.createElement('option');
    opt.value = 'FAKE_TYPE_XYZ';
    opt.textContent = 'Fake';
    sel.appendChild(opt);
    sel.value = 'FAKE_TYPE_XYZ';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#insp-type-reason')).toBeVisible();
  await expect(page.locator('#insp-type-reason')).toContainText('catalog');
  const project = await saveAndRead(page, room);
  expect(project.elements.find((e) => e.id === 'api')?.type).toBe('APPLICATION_COMPONENT');
});

test(`[${CHANGE}/AC-4] documentation edit is stored on the saved element and shown again after reload`, async ({ page }) => {
  const room = 'lw-chg-001-ac4-doc';
  await boot(page, room);
  await selectNode(page, 'api');
  await openInspector(page);
  await commit(page, '#insp-doc', 'Pays for the gateway');
  const project = await saveAndRead(page, room);
  expect(project.elements.find((e) => e.id === 'api')?.documentation).toBe('Pays for the gateway');
  await reloadRoom(page);
  await selectNode(page, 'api');
  await openInspector(page);
  await expect(page.locator('#insp-doc')).toHaveValue('Pays for the gateway');
});

test(`[${CHANGE}/AC-4] labels edit is stored on the saved element and shown again after reload`, async ({ page }) => {
  const room = 'lw-chg-001-ac4-tags';
  await boot(page, room);
  await selectNode(page, 'api');
  await openInspector(page);
  await commit(page, '#insp-tags', 'payments, public');
  const project = await saveAndRead(page, room);
  expect(project.elements.find((e) => e.id === 'api')?.tags).toEqual(['payments', 'public']);
  await reloadRoom(page);
  await selectNode(page, 'api');
  await openInspector(page);
  await expect(page.locator('#insp-tags')).toHaveValue('payments, public');
});

test(`[${CHANGE}/AC-4] properties edit is stored on the saved element and shown again after reload`, async ({ page }) => {
  const room = 'lw-chg-001-ac4-props';
  await boot(page, room);
  await selectNode(page, 'api');
  await openInspector(page);
  await commit(page, '#insp-doc', 'Owned by platform');
  await commit(page, '#insp-props', 'tier=gold');
  const project = await saveAndRead(page, room);
  const el = project.elements.find((e) => e.id === 'api');
  expect(el?.properties).toEqual({ tier: 'gold' });
  expect(el?.documentation).toBe('Owned by platform');
  await reloadRoom(page);
  await selectNode(page, 'api');
  await openInspector(page);
  await expect(page.locator('#insp-doc')).toHaveValue('Owned by platform');
  const props = await page.locator('#insp-props').inputValue();
  expect(props).toContain('tier=gold');
  expect(props).not.toContain('documentation=');
});

test(`[${CHANGE}/AC-5] picking a catalog type is saved`, async ({ page }) => {
  const room = 'lw-chg-001-ac5';
  await boot(page, room);
  await selectNode(page, 'api');
  await openInspector(page);
  await expect(page.locator('#insp-type')).toBeEnabled();
  await page.selectOption('#insp-type', 'SYSTEM_SOFTWARE');
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; type: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.id === 'api')?.type === 'SYSTEM_SOFTWARE';
  });
  const project = await saveAndRead(page, room);
  expect(project.elements.find((e) => e.id === 'api')?.type).toBe('SYSTEM_SOFTWARE');
});

test(`[${CHANGE}/AC-6] several objects selected shows the count and a mixed title`, async ({ page }) => {
  const room = 'lw-chg-001-ac6';
  await boot(page, room);
  const a = await nodeCenter(page, 'analyst');
  const b = await nodeCenter(page, 'api');
  await page.mouse.click(a.x, a.y);
  await shiftClick(page, b.x, b.y);
  await openInspector(page);
  await expect(page.locator('#inspector-empty')).toHaveText('2 selected');
  await expect(page.locator('#insp-title-mixed')).toBeVisible();
  await expect(page.locator('#insp-title')).toHaveValue('');
});

test(`[${CHANGE}/AC-7] one edit of a shared description is stored on every selected element`, async ({ page }) => {
  const room = 'lw-chg-001-ac7';
  await boot(page, room);
  await selectNode(page, 'analyst');
  await openInspector(page);
  await commit(page, '#insp-desc', 'Same note');
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; subtitle: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.id === 'analyst')?.subtitle === 'Same note';
  });
  await selectNode(page, 'api');
  await expect(page.locator('#insp-desc')).toHaveValue('');
  await commit(page, '#insp-desc', 'Same note');
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; subtitle: string }[] } } } } }).__lw;
    return w.collab.ui.spec.nodes.find((n) => n.id === 'api')?.subtitle === 'Same note';
  });
  const a = await nodeCenter(page, 'analyst');
  const b = await nodeCenter(page, 'api');
  await page.mouse.click(a.x, a.y);
  await shiftClick(page, b.x, b.y);
  await expect(page.locator('#insp-desc')).toHaveValue('Same note');
  await commit(page, '#insp-desc', 'Updated note');
  await page.waitForFunction(() => {
    const w = (window as unknown as { __lw: { collab: { ui: { spec: { nodes: { id: string; subtitle: string }[] } } } } }).__lw;
    const sub = (id: string) => w.collab.ui.spec.nodes.find((n) => n.id === id)?.subtitle;
    return sub('analyst') === 'Updated note' && sub('api') === 'Updated note';
  });
  const project = await saveAndRead(page, room);
  expect(project.elements.find((e) => e.id === 'analyst')?.description).toBe('Updated note');
  expect(project.elements.find((e) => e.id === 'api')?.description).toBe('Updated note');
});
