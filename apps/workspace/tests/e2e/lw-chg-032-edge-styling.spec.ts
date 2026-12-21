// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-032 P4 e2e: the edge style control offers Elbow and Straight and
 * nothing else (AC-1), and a view without edgeRouting defaults to Elbow (AC-4).
 * Unit-level coverage of the same scenarios lives in
 * packages/arch-render/src/editor/lw-chg-032-edge-styling.test.ts.
 */
import { expect, test } from '@playwright/test';
import { forEachViewport } from './viewports.js';
import { openRoom, seedModel } from './helpers.js';

const CHANGE = 'lw-chg-032-canvas-edges-palette-presentation';
const ROOM = 'lw-chg-032-sty-room';

test.beforeAll(async () => {
  await seedModel(ROOM);
});

forEachViewport(`[${CHANGE}/AC-1] edge style control offers Elbow and Straight only`, async ({ page }) => {
  await openRoom(page, ROOM);
  const seg = page.locator('span.seg[role="group"]').filter({ has: page.locator('#btn-routing-elbow') });
  await expect(seg).toBeVisible();
  // Exactly two style buttons, and no Curve button anywhere in the page.
  await expect(page.locator('#btn-routing-elbow')).toBeVisible();
  await expect(page.locator('#btn-routing-straight')).toBeVisible();
  await expect(page.locator('#btn-routing-curve')).toHaveCount(0);
  await expect(seg.locator('button')).toHaveCount(2);

  // Switching to Straight activates Straight and deactivates Elbow.
  await page.click('#btn-routing-straight');
  await expect(page.locator('#btn-routing-straight')).toHaveClass(/active/);
  await expect(page.locator('#btn-routing-elbow')).not.toHaveClass(/active/);
  // And back to Elbow.
  await page.click('#btn-routing-elbow');
  await expect(page.locator('#btn-routing-elbow')).toHaveClass(/active/);
  await expect(page.locator('#btn-routing-straight')).not.toHaveClass(/active/);
});

forEachViewport(`[${CHANGE}/AC-4] a view without edgeRouting defaults to Elbow`, async ({ page }) => {
  await openRoom(page, ROOM);
  // The seeded project has no edgeRouting: Elbow is the active default.
  await expect(page.locator('#btn-routing-elbow')).toHaveClass(/active/);
  await expect(page.locator('#btn-routing-straight')).not.toHaveClass(/active/);
});
