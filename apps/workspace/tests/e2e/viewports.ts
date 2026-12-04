// SPDX-License-Identifier: AGPL-3.0-only
/** Shared viewport constants + runner for multi-size e2e scenarios (L-01/L-11). */
import { test, type Page } from '@playwright/test';

export const VIEWPORTS = [
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1024x640', width: 1024, height: 640 },
  { name: '1280x557', width: 1280, height: 557 },
] as const;

export type Viewport = (typeof VIEWPORTS)[number];

/** Run the same test body once per viewport (fresh context per size). */
export function forEachViewport(
  name: string,
  fn: (args: { viewport: Viewport; page: Page }) => Promise<void> | void,
): void {
  for (const viewport of VIEWPORTS) {
    test(`${name} @ ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await fn({ viewport, page });
    });
  }
}
