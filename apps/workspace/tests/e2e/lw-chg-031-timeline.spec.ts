// SPDX-License-Identifier: AGPL-3.0-only
// lw-chg-031-timeline-playback (LW-UI-035): e2e for the timeline bar over the
// ArchJSON time layers. The seed is tools/fixtures/arch-diagram/time-layers.archjson
// (baseline, 2026-q3 "3Q2026", 2027): steps Base, 3Q2026, 2027; with 2027 hidden
// the counter shows two steps. Playback is local: the shared Y.Doc never changes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { apiContext, openRoom, seedModel, setTheme } from './helpers.js';
import { forEachViewport } from './viewports.js';

const CHANGE = 'lw-chg-031-timeline-playback';
const ROOM = 'lw-chg-031-room';
const ROOM_HIDDEN = 'lw-chg-031-hidden-room';
const ROOM_PLAIN = 'lw-chg-031-plain-room';
const ARTIFACTS = join(fileURLToPath(new URL('.', import.meta.url)), 'artifacts');

const fixture = JSON.parse(
  readFileSync(
    join(fileURLToPath(new URL('.', import.meta.url)), '../../../../tools/fixtures/arch-diagram/time-layers.archjson'),
    'utf8',
  ),
) as Record<string, unknown>;

type TimelineState = { stepIndex: number; playing: boolean; active: boolean };
type SpecNode = { id: string; title: string; x: number; y: number; timeLayerVisual?: string };

function timelineState(page: Page): Promise<TimelineState> {
  return page.evaluate(() => {
    const w = window as unknown as { __lw: { collab: { timeline: { state: TimelineState } } } };
    const s = w.__lw.collab.timeline.state;
    return { stepIndex: s.stepIndex, playing: s.playing, active: s.active };
  });
}

function specNodes(page: Page): Promise<SpecNode[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __lw: { collab: { ui: { spec: { nodes: SpecNode[] } } } } };
    return w.__lw.collab.ui.spec.nodes.map((n) => ({
      id: n.id,
      title: n.title,
      x: n.x,
      y: n.y,
      timeLayerVisual: n.timeLayerVisual,
    }));
  });
}

/** Base64 of the whole Y.Doc state: equality means no write happened. */
function docSnapshot(page: Page): Promise<string> {
  return page.evaluate(() => {
    const w = window as unknown as { __lw: { encodeState: () => Uint8Array } };
    const bytes = w.__lw.encodeState();
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  });
}

function sharedActiveLayer(page: Page): Promise<string> {
  return page.evaluate(() => {
    const w = window as unknown as { __lw: { ydoc: { getMap: (n: string) => { get: (k: string) => unknown } } } };
    return String(w.__lw.ydoc.getMap('meta').get('activeTimeLayerId') ?? 'base');
  });
}

/** The fixture has two baseline nodes; openRoom waits for three. */
async function openTimelineRoom(page: Page, room = ROOM): Promise<void> {
  page.on('dialog', (d) => {
    throw new Error(`native dialog appeared (${d.type()}): ${d.message()}`);
  });
  await page.goto(`/#model/${room}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(
    () =>
      (window as unknown as { __lw?: unknown }).__lw !== undefined &&
      document.getElementById('collab-status')?.classList.contains('connected'),
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __lw?: { collab: { ui: { spec: { nodes: unknown[] } } } } };
      return (w.__lw?.collab.ui.spec.nodes.length ?? 0) >= 2;
    },
    undefined,
    { timeout: 30_000 },
  );
  await expect(page.locator('#timeline-bar')).toBeVisible();
}

async function expectStep(page: Page, title: string, counter: string): Promise<void> {
  await expect(page.locator('#timeline-step-title')).toHaveText(title);
  await expect(page.locator('#timeline-step-counter')).toHaveText(counter);
}

/** Drop focus from any control so the canvas keydown handler receives the keys. */
async function blurActive(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function setSlider(page: Page, value: number): Promise<void> {
  await page.evaluate((v) => {
    const s = document.getElementById('timeline-slider') as HTMLInputElement;
    s.value = String(v);
    s.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

test.beforeAll(async () => {
  const ctx = await apiContext();
  for (const [room, project] of [
    [ROOM, fixture],
    [ROOM_HIDDEN, { ...fixture, timeLayers: (fixture.timeLayers as { id: string; visible?: boolean }[]).map((l) => (l.id === '2027' ? { ...l, visible: false } : l)) }],
  ] as const) {
    const res = await ctx.post(`/api/models/${room}/save`, { data: { project } });
    expect(res.ok(), `seed save failed for ${room}: ${res.status()} ${await res.text()}`).toBe(true);
  }
  await ctx.dispose();
  await seedModel(ROOM_PLAIN);
});

test(`[${CHANGE}/AC-1] steps are Base, 3Q2026, 2027 and the counter shows three`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  await expectStep(page, 'Baseline layer', 'step 1 of 3');
  await expect(page.locator('#timeline-slider')).toHaveAttribute('max', '2');
  const steps = await page.evaluate(() => {
    const w = window as unknown as { __lw: { collab: { timeline: { steps: { layerId: string; label: string }[] } } } };
    return w.__lw.collab.timeline.steps.map((s) => [s.layerId, s.label]);
  });
  expect(steps).toEqual([['base', 'Base'], ['2026-q3', '3Q2026'], ['2027', '2027']]);
  await page.locator('#timeline-forward').click();
  await expectStep(page, 'Layer 3Q2026', 'step 2 of 3');
  await page.locator('#timeline-forward').click();
  await expectStep(page, 'Layer 2027', 'step 3 of 3');
});

test(`[${CHANGE}/AC-2] a hidden layer is not played: two steps, play never lands on it`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page, ROOM_HIDDEN);
  await expectStep(page, 'Baseline layer', 'step 1 of 2');
  await expect(page.locator('#timeline-slider')).toHaveAttribute('max', '1');
  await page.locator('#timeline-play').click();
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __lw: { collab: { timeline: { state: TimelineState } } } };
      return w.__lw.collab.timeline.state.stepIndex === 1 && !w.__lw.collab.timeline.state.playing;
    },
    undefined,
    { timeout: 6_000 },
  );
  await expectStep(page, 'Layer 3Q2026', 'step 2 of 2');
  const steps = await page.evaluate(() => {
    const w = window as unknown as { __lw: { collab: { timeline: { steps: { layerId: string }[] } } } };
    return w.__lw.collab.timeline.steps.map((s) => s.layerId);
  });
  expect(steps).toEqual(['base', '2026-q3']);
});

test(`[${CHANGE}/AC-3] play advances one step per second, pause keeps the step, play stops at the last step`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  await page.locator('#timeline-play').click();
  expect((await timelineState(page)).playing).toBe(true);
  await page.waitForFunction(
    () => (window as unknown as { __lw: { collab: { timeline: { state: TimelineState } } } }).__lw.collab.timeline.state.stepIndex === 1,
    undefined,
    { timeout: 4_000 },
  );
  // Pause keeps the current step.
  await page.locator('#timeline-play').click();
  expect((await timelineState(page)).playing).toBe(false);
  await page.waitForTimeout(1_300);
  expect((await timelineState(page)).stepIndex).toBe(1);
  // Resume and let it run to the end: it stops there without looping.
  await page.locator('#timeline-play').click();
  await page.waitForFunction(
    () => {
      const s = (window as unknown as { __lw: { collab: { timeline: { state: TimelineState } } } }).__lw.collab.timeline.state;
      return s.stepIndex === 2 && !s.playing;
    },
    undefined,
    { timeout: 6_000 },
  );
  await page.waitForTimeout(1_300);
  const end = await timelineState(page);
  expect(end.stepIndex).toBe(2);
  expect(end.playing).toBe(false);
  await expectStep(page, 'Layer 2027', 'step 3 of 3');
});

test(`[${CHANGE}/AC-4] step back, step forward and the slider move through the played steps and clamp`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  // Before the first interaction the ends do not clamp the activation.
  await page.locator('#timeline-back').click();
  await expectStep(page, 'Baseline layer', 'step 1 of 3');
  await expect(page.locator('#timeline-back')).toBeDisabled();
  await page.locator('#timeline-forward').click();
  await expectStep(page, 'Layer 3Q2026', 'step 2 of 3');
  await setSlider(page, 2);
  await expectStep(page, 'Layer 2027', 'step 3 of 3');
  await expect(page.locator('#timeline-forward')).toBeDisabled();
  await page.locator('#timeline-back').click();
  await expectStep(page, 'Layer 3Q2026', 'step 2 of 3');
  await setSlider(page, 0);
  await expectStep(page, 'Baseline layer', 'step 1 of 3');
});

test(`[${CHANGE}/AC-5] every step shows the whole composed diagram with the cumulative emphasis`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  // Base: the baseline names and layout.
  await page.locator('#timeline-play').click();
  await page.locator('#timeline-play').click(); // pause at Base
  let nodes = await specNodes(page);
  expect(nodes.map((n) => n.id).sort()).toEqual(['a', 'b']);
  expect(nodes.find((n) => n.id === 'a')?.title).toBe('Service A');
  // 3Q2026: patched name, moved node, emphasis on the changed objects.
  await setSlider(page, 1);
  nodes = await specNodes(page);
  expect(nodes.map((n) => n.id).sort()).toEqual(['a', 'b']);
  const a1 = nodes.find((n) => n.id === 'a')!;
  const b1 = nodes.find((n) => n.id === 'b')!;
  expect(a1.title).toBe('Service A (scaled)');
  expect(a1.timeLayerVisual).toBe('emphasis');
  expect(b1.x).toBe(300);
  expect(b1.y).toBe(40);
  expect(b1.timeLayerVisual).toBe('emphasis');
  // 2027: the deprecated object keeps its distinct style, the rest stays cumulative.
  await setSlider(page, 2);
  nodes = await specNodes(page);
  expect(nodes.map((n) => n.id).sort()).toEqual(['a', 'b']);
  expect(nodes.find((n) => n.id === 'b')?.timeLayerVisual).toBe('deprecated');
  expect(nodes.find((n) => n.id === 'a')?.timeLayerVisual).toBe('emphasis');
});

test(`[${CHANGE}/AC-6] the per-step summary lists the layer deltas; deprecated uses the Badge variant`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  const summary = page.locator('#timeline-summary');
  await expect(summary).toHaveText('Baseline state, no changes in this step');
  await page.locator('#timeline-back').click(); // activates the lens at Base
  await expect(summary).toHaveText('Baseline state, no changes in this step');
  await setSlider(page, 1);
  await expect(summary).toContainText('In this step:');
  await expect(summary).toContainText('Service A');
  await expect(summary).toContainText('SQL');
  await expect(summary).toContainText('DB B');
  await expect(summary.locator('.badge.changed')).toHaveCount(3);
  // The legend explains the kinds on the right (write session).
  await expect(page.locator('#timeline-legend')).toContainText('inherited, muted');
  await setSlider(page, 2);
  const badge = page.locator('[data-testid="timeline-deprecated-badge"]');
  await expect(badge).toHaveCount(1);
  await expect(badge).toHaveText('Deprecated');
  await expect(badge).toHaveClass(/badge/);
  await expect(badge).toHaveClass(/deprecated/);
  // Signal-red dashed variant (frame 135:5006), from the semantic accent token.
  await expect(badge).toHaveCSS('color', 'rgb(181, 52, 26)');
  await expect(badge).toHaveCSS('border-top-style', 'dashed');
  await expect(badge.locator('xpath=following-sibling::span')).toHaveText('DB B');
});

test(`[${CHANGE}/AC-7] an editor session plays without writing: shared layer, Y.Doc and model file unchanged`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  // The connect-time hydration (client ensureDocShape skeleton vs disk model)
  // settles through the autosave debounce; read the baseline after it so the
  // comparison measures playback only, not the pre-existing merge quirk.
  await page.waitForTimeout(3_000);
  const before = await docSnapshot(page);
  const layerBefore = await sharedActiveLayer(page);
  expect(layerBefore).toBe('base');
  const ctxBefore = await apiContext();
  const modelBefore = await ctxBefore.get(`/api/models/${ROOM}`).then((r) => r.text());
  await ctxBefore.dispose();

  // Play through the whole timeline, step and drag.
  await page.locator('#timeline-play').click();
  await page.waitForFunction(
    () => {
      const s = (window as unknown as { __lw: { collab: { timeline: { state: TimelineState } } } }).__lw.collab.timeline.state;
      return s.stepIndex === 2 && !s.playing;
    },
    undefined,
    { timeout: 8_000 },
  );
  await page.locator('#timeline-back').click();
  await setSlider(page, 0);
  await page.keyboard.press('Escape'); // leave the lens

  expect(await sharedActiveLayer(page)).toBe(layerBefore);
  expect(await docSnapshot(page)).toBe(before);
  // The Layer menu still writes: selecting a layer changes the shared state.
  await page.locator('#btn-layer-menu').click();
  await page.locator('#time-layer-buttons button', { hasText: '3Q2026' }).click();
  expect(await sharedActiveLayer(page)).toBe('2026-q3');
  // Back to base for the file comparison; wait past the autosave debounce.
  // The dropdown closes on every item click, so reopen it first.
  await page.locator('#btn-layer-menu').click();
  await page.locator('#time-layer-buttons button', { hasText: 'Base' }).click();
  expect(await sharedActiveLayer(page)).toBe('base');
  await page.waitForTimeout(3_000);
  const ctx = await apiContext();
  const modelAfter = await ctx.get(`/api/models/${ROOM}`).then((r) => r.text());
  await ctx.dispose();
  expect(JSON.parse(modelAfter)).toEqual(JSON.parse(modelBefore));
});

test(`[${CHANGE}/AC-7] selecting a layer in the Layer menu mid-play exits the local lens`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  await page.locator('#timeline-play').click();
  await page.waitForFunction(
    () => (window as unknown as { __lw: { collab: { timeline: { state: TimelineState } } } }).__lw.collab.timeline.state.stepIndex >= 1,
    undefined,
    { timeout: 4_000 },
  );
  await page.locator('#btn-layer-menu').click();
  await page.locator('#time-layer-buttons button', { hasText: '2027' }).click();
  const state = await timelineState(page);
  expect(state.active).toBe(false);
  expect(state.playing).toBe(false);
  expect(await sharedActiveLayer(page)).toBe('2027');
  // The canvas follows the shared layer: b is deprecated there.
  const nodes = await specNodes(page);
  expect(nodes.find((n) => n.id === 'b')?.timeLayerVisual).toBe('deprecated');
});

test(`[${CHANGE}/AC-8] a read-only session plays the timeline locally`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  page.on('dialog', (d) => {
    throw new Error(`native dialog appeared (${d.type()}): ${d.message()}`);
  });
  await page.goto(`/?readonly=1#model/${ROOM}`);
  await page.waitForSelector('#diagram-pane:not(.hidden)', { timeout: 15_000 });
  await page.waitForFunction(
    () => (window as unknown as { __lw?: unknown }).__lw !== undefined,
    undefined,
    { timeout: 15_000 },
  );
  await expect(page.locator('#collab-readonly')).toBeVisible();
  await expect(page.locator('#timeline-bar')).toBeVisible();
  const before = await docSnapshot(page);
  await page.locator('#timeline-play').click();
  await page.waitForFunction(
    () => {
      const s = (window as unknown as { __lw: { collab: { timeline: { state: TimelineState } } } }).__lw.collab.timeline.state;
      return s.stepIndex === 2 && !s.playing;
    },
    undefined,
    { timeout: 8_000 },
  );
  await expectStep(page, 'Layer 2027', 'step 3 of 3');
  expect(await docSnapshot(page)).toBe(before);
  // The read-only note replaces the legend (frame 126:5938).
  await expect(page.locator('[data-testid="timeline-readonly-note"]')).toContainText('Read-only: playback is local to you');
  // Write actions stay disabled with the reason.
  await expect(page.locator('#btn-add-node')).toBeDisabled();
  await expect(page.locator('#btn-time-layer-new')).toBeDisabled();
});

test(`[${CHANGE}/AC-9] a model without time layers shows no bar and works as today`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM_PLAIN);
  await expect(page.locator('#timeline-bar')).toBeHidden();
  const nodes = await specNodes(page);
  expect(nodes.length).toBe(3);
  // Playback shortcuts do nothing without a bar.
  await page.keyboard.press('p');
  const state = await timelineState(page);
  expect(state.active).toBe(false);
  expect(state.playing).toBe(false);
});

forEachViewport(`[${CHANGE}/AC-10] the bar sits above the tool island, clear of the island and the minimap`, async ({ page, viewport }) => {
  await openTimelineRoom(page);
  const bar = await page.locator('#timeline-bar').boundingBox();
  const island = await page.locator('#tool-island').boundingBox();
  const minimap = await page.locator('#minimap').boundingBox();
  expect(bar, 'bar box').not.toBeNull();
  expect(island, 'island box').not.toBeNull();
  expect(minimap, 'minimap box').not.toBeNull();
  // Directly above the island: the bar bottom touches the island top gap.
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(island!.y + 1);
  expect(island!.y - (bar!.y + bar!.height)).toBeLessThanOrEqual(12);
  // No overlap with the island or the minimap.
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlaps(bar!, island!), 'bar overlaps island').toBe(false);
  expect(overlaps(bar!, minimap!), 'bar overlaps minimap').toBe(false);
  // The bar fits the window.
  expect(bar!.x).toBeGreaterThanOrEqual(0);
  expect(bar!.x + bar!.width).toBeLessThanOrEqual(viewport.width);
  await page.screenshot({ path: join(ARTIFACTS, `LW-UI-035-${viewport.name}-light.png`) });
});

test(`[${CHANGE}/AC-11] keyboard: registry shortcuts, focused slider arrows, focusable controls, hint`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  await expect(page.locator('#timeline-hint')).toBeVisible();
  await expect(page.locator('#timeline-hint')).toContainText('P');
  // Every control is focusable.
  for (const id of ['timeline-back', 'timeline-play', 'timeline-forward', 'timeline-slider']) {
    await page.locator(`#${id}`).focus();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(id);
  }
  // Shortcuts from the canvas: P plays, P pauses, comma/period step.
  await blurActive(page);
  await page.keyboard.press('p');
  expect((await timelineState(page)).playing).toBe(true);
  await page.keyboard.press('p');
  expect((await timelineState(page)).playing).toBe(false);
  await page.keyboard.press('.');
  await expectStep(page, 'Layer 3Q2026', 'step 2 of 3');
  await page.keyboard.press(',');
  await expectStep(page, 'Baseline layer', 'step 1 of 3');
  // LW-UI-035: arrows step from the canvas too.
  await page.keyboard.press('ArrowRight');
  await expectStep(page, 'Layer 3Q2026', 'step 2 of 3');
  await page.keyboard.press('ArrowLeft');
  await expectStep(page, 'Baseline layer', 'step 1 of 3');
  // The focused slider moves with the arrow keys.
  await page.locator('#timeline-slider').focus();
  await page.keyboard.press('ArrowRight');
  await expectStep(page, 'Layer 3Q2026', 'step 2 of 3');
  await page.keyboard.press('ArrowLeft');
  await expectStep(page, 'Baseline layer', 'step 1 of 3');
  // Escape leaves the lens; the help modal lists the playback rows.
  await blurActive(page);
  await page.keyboard.press('Escape');
  expect((await timelineState(page)).active).toBe(false);
  await page.keyboard.press('?');
  await expect(page.locator('.shortcut-help')).toContainText('Play / pause timeline');
  await expect(page.locator('.shortcut-help')).toContainText('Timeline step back');
  await page.keyboard.press('Escape');
});

test(`[${CHANGE}/AC-12] light and dark themes use the brand tokens, the slider accent is signal red`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  await setSlider(page, 1);
  const barBg = () => page.locator('#timeline-bar').evaluate((el) => getComputedStyle(el).backgroundColor);
  const accent = () => page.locator('#timeline-bar .timeline-stop-dot.current').evaluate((el) => getComputedStyle(el).backgroundColor);
  const hintColor = () => page.locator('#timeline-hint').evaluate((el) => getComputedStyle(el).color);
  await setTheme(page, 'light');
  expect(await barBg()).toBe('rgb(255, 255, 255)'); // --bg-surface light
  expect(await accent()).toBe('rgb(229, 72, 45)'); // --brand-signal light
  expect(await hintColor()).toBe('rgb(250, 249, 246)'); // --text-inverse light: readable on the dark tooltip
  await page.screenshot({ path: join(ARTIFACTS, 'LW-UI-035-1280x720-light.png') });
  await setTheme(page, 'dark');
  expect(await barBg()).toBe('rgb(26, 30, 36)'); // --bg-surface dark
  expect(await accent()).toBe('rgb(255, 122, 92)'); // --brand-signal dark
  expect(await hintColor()).toBe('rgb(17, 20, 24)'); // --text-inverse dark: readable on the inverted tooltip
  await page.screenshot({ path: join(ARTIFACTS, 'LW-UI-035-1280x720-dark.png') });
});

test(`[${CHANGE}/AC-13] every timeline string is localized in en, ru and zh-CN without overflow`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTimelineRoom(page);
  await setSlider(page, 2);
  // Expected strings come from the catalogs (the single source of truth), so
  // this spec file stays English like the rest of the repository.
  const i18nDir = join(fileURLToPath(new URL('.', import.meta.url)), '../../public/i18n');
  for (const lang of ['en', 'ru', 'zh-CN'] as const) {
    const catalog = JSON.parse(readFileSync(join(i18nDir, lang, 'strings.json'), 'utf8')) as Record<string, string>;
    const title = catalog['timeline.titleLayer']!.replace('{label}', '2027');
    const counter = catalog['timeline.step']!.replace('{index}', '3').replace('{count}', '3');
    await page.selectOption('select[data-lang-choice]', lang);
    await expect(page.locator('#timeline-play')).toHaveAttribute('aria-label', catalog['timeline.play']!);
    await expect(page.locator('#timeline-step-title')).toHaveText(title);
    await expect(page.locator('#timeline-step-counter')).toHaveText(counter);
    await expect(page.locator('#timeline-summary')).toContainText(catalog['timeline.kind.deprecated']!);
    await expect(page.locator('#timeline-hint')).toBeVisible();
    await expect(page.locator('#timeline-hint')).toHaveText(catalog['timeline.hint']!);
    const overflow = await page.locator('#timeline-bar').evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(overflow, `bar overflow in ${lang}`).toBe(true);
    await page.screenshot({ path: join(ARTIFACTS, `LW-UI-035-1280x720-light-${lang}.png`) });
  }
});