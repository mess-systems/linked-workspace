// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-018-button-icons (LW-FR-EDT-002, LW-UI-023): Playwright e2e for the
 * top bar icons. AC-1 icons present after load and after a language switch,
 * AC-2 accessible names unchanged and icons aria-hidden, AC-3 audited frame
 * buttons, AC-4 top bar fits at 1024x640 in en/ru/zh-CN.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { nodeCenter, openRoom, seedModel } from './helpers.js';

const CHANGE = 'lw-chg-018-button-icons';
const ROOM = 'lw-chg-018-room';
const LANGS = ['en', 'ru', 'zh-CN'] as const;
type Lang = (typeof LANGS)[number];

const I18N = join(fileURLToPath(new URL('.', import.meta.url)), '../../public/i18n');
const catalogs = Object.fromEntries(
  LANGS.map((lang) => [lang, JSON.parse(readFileSync(join(I18N, lang, 'strings.json'), 'utf8')) as Record<string, string>]),
) as Record<Lang, Record<string, string>>;

test.beforeAll(async () => {
  await seedModel(ROOM);
});

test(`[${CHANGE}/AC-1] top bar icons present after load: save shows check, import upload, export download and chevron, agent bot`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'check');
  await expect(page.locator('#btn-import svg.lw-icon')).toHaveAttribute('data-icon', 'upload');
  await expect(page.locator('#btn-export-menu svg.lw-icon').first()).toHaveAttribute('data-icon', 'download');
  await expect(page.locator('#btn-export-menu svg.lw-icon-chevron')).toHaveAttribute('data-icon', 'chevron-down');
  await expect(page.locator('#btn-export-menu svg.lw-icon')).toHaveCount(2);
  await expect(page.locator('#btn-agent svg.lw-icon')).toHaveAttribute('data-icon', 'bot');
});

test(`[${CHANGE}/AC-1] an edit shows save and saving the model shows check again`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'check');
  const from = await nodeCenter(page, 'api');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 48, from.y + 36);
  await page.mouse.up();
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'save');
  await page.locator('#btn-save').click();
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'check');
});

test(`[${CHANGE}/AC-1] saving shows loader-circle`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  let release: (status: number) => void = () => {};
  const gate = new Promise<number>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/models/*/save', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    const status = await gate;
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: '{}',
    });
  });
  await page.locator('#btn-save').click();
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'loader-circle');
  release(200);
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'check');
});

test(`[${CHANGE}/AC-1] a failed save shows circle-alert`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await page.route('**/api/models/*/save', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'no', code: 'INTERNAL' }),
    });
  });
  await page.locator('#btn-save').click();
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'circle-alert');
});

test(`[${CHANGE}/AC-1] icons survive a language switch to Russian and Chinese`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'check');
  for (const lang of ['ru', 'zh-CN'] as const) {
    await page.locator('select[data-lang-choice]').selectOption(lang);
    await expect(page.locator('#btn-import [data-i18n="menu.import"]')).toHaveText(catalogs[lang]['menu.import']);
    await expect(page.locator('#btn-import svg.lw-icon')).toHaveAttribute('data-icon', 'upload');
    await expect(page.locator('#btn-export-menu svg.lw-icon').first()).toHaveAttribute('data-icon', 'download');
    await expect(page.locator('#btn-export-menu svg.lw-icon-chevron')).toHaveAttribute('data-icon', 'chevron-down');
    await expect(page.locator('#btn-agent svg.lw-icon')).toHaveAttribute('data-icon', 'bot');
    await expect(page.locator('#btn-save svg.lw-icon')).toHaveAttribute('data-icon', 'check');
  }
});

test(`[${CHANGE}/AC-2] icons are aria-hidden and the save button keeps its title key`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  const icons = page.locator('#topbar svg.lw-icon');
  const count = await icons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(icons.nth(i)).toHaveAttribute('aria-hidden', 'true');
  }
  await expect(page.locator('#btn-save')).toHaveAttribute('data-i18n-title', 'save.title');
  const lang = (await page.evaluate(() => document.documentElement.lang)) as Lang;
  await expect(page.locator('#btn-save')).toHaveAttribute('title', catalogs[lang]['save.title']);
});

test(`[${CHANGE}/AC-3] audited text buttons show the icon from their frame`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  const cases: [string, string][] = [
    ['#btn-save svg.lw-icon', 'check'],
    ['#btn-import svg.lw-icon', 'upload'],
    ['#btn-export-menu svg.lw-icon:not(.lw-icon-chevron)', 'download'],
    ['#btn-export-menu svg.lw-icon-chevron', 'chevron-down'],
    ['#btn-agent svg.lw-icon', 'bot'],
    ['#btn-add-node svg.lw-icon:not(.lw-icon-chevron)', 'plus'],
    ['#btn-add-node svg.lw-icon-chevron', 'chevron-down'],
    ['#btn-layer-menu svg.lw-icon:not(.lw-icon-chevron)', 'layers'],
    ['#btn-layer-menu svg.lw-icon-chevron', 'chevron-down'],
    ['#edit-delete svg.lw-icon', 'trash'],
    ['#edge-delete svg.lw-icon', 'trash'],
    ['#agent-apply svg.lw-icon', 'check'],
    ['#agent-discard svg.lw-icon', 'x'],
    ['#agent-retry svg.lw-icon', 'refresh-cw'],
  ];
  for (const [sel, name] of cases) {
    await expect(page.locator(sel)).toHaveAttribute('data-icon', name);
  }
});

test(`[${CHANGE}/AC-4] top bar fits at 1024x640 in English, Russian and Chinese`, async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await openRoom(page, ROOM);
  for (const lang of LANGS) {
    await page.evaluate((l) => localStorage.setItem('linked-workspace.lang', l), lang);
    await page.reload();
    await page.setViewportSize({ width: 1024, height: 640 });
    await expect(page.locator('#btn-import [data-i18n="menu.import"]')).toHaveText(catalogs[lang]['menu.import']);
    const metrics = await page.locator('#topbar').evaluate((el) => {
      const bar = el as HTMLElement;
      return `${bar.scrollWidth}/${bar.clientWidth}`;
    });
    const fits = await page.locator('#topbar').evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits, `${lang} ${metrics}`).toBe(true);
    const buttons = page.locator('#topbar button:visible');
    const n = await buttons.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const box = await buttons.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(1024);
    }
  }
});
