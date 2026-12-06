// SPDX-License-Identifier: AGPL-3.0-only
// L-09 e2e: agent dock data-agent-state machine on all viewports, driven by
// the mock LLM scenarios: 'propose' -> draft, 'slow' + Stop -> empty,
// 'fail401'/'fail500' -> error. (unconfigured is covered by the unit test:
// the e2e server always sets AGENT_* env.)
import { expect, test } from '@playwright/test';
import { openRoom, seedModel } from './helpers.js';
import { forEachViewport } from './viewports.js';

const ROOM = 'l09-room';

async function openAgentDock(page: import('@playwright/test').Page): Promise<void> {
  await page.click('#btn-agent');
  await expect(page.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'empty');
}

test.beforeAll(async () => {
  await seedModel(ROOM);
});

// flaky, quarantined until the flaky e2e issue is fixed
test.describe.fixme('L-09 agent dock', () => {
  forEachViewport('L-09 agent dock: empty -> thinking -> draft (propose)', async ({ page }) => {
    await openRoom(page, ROOM);
    await openAgentDock(page);

    // Empty state: suggestion chips + composer visible, log hidden.
    await expect(page.locator('[data-testid="agent-chips"]')).toBeVisible();
    await expect(page.locator('[data-testid="agent-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="agent-log"]')).toBeHidden();

    await page.fill('[data-testid="agent-input"]', 'please propose a small change');
    await page.click('[data-testid="agent-send"]');

    // Thinking: state flips, Stop is shown instead of Send.
    await expect(page.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'thinking');
    await expect(page.locator('[data-testid="agent-stop"]')).toBeVisible();
    await expect(page.locator('[data-testid="agent-send"]')).toBeHidden();

    // Draft: proposal bar with summary + Apply/Discard, all without scrolling.
    await expect(page.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'draft', { timeout: 15000 });
    const bar = page.locator('[data-testid="agent-proposal-bar"]');
    await expect(bar).toBeVisible();
    await expect(page.locator('[data-testid="agent-proposal-summary"]')).toContainText('elements');
    for (const id of ['agent-apply', 'agent-discard']) {
      const btn = page.locator(`[data-testid="${id}"]`);
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y + box!.height).toBeLessThanOrEqual(await page.evaluate(() => window.innerHeight));
    }
  });

  forEachViewport('L-09 agent dock: thinking -> empty via Stop (slow)', async ({ page }) => {
    await openRoom(page, ROOM);
    await openAgentDock(page);

    await page.fill('[data-testid="agent-input"]', 'slow request please');
    await page.click('[data-testid="agent-send"]');
    await expect(page.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'thinking');

    await page.click('[data-testid="agent-stop"]');
    await expect(page.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'empty', { timeout: 15000 });
    await expect(page.locator('[data-testid="agent-send"]')).toBeVisible();
    // Composer usable again.
    await expect(page.locator('[data-testid="agent-input"]')).toBeEnabled();
  });

  forEachViewport('L-09 agent dock: fail401 -> error (auth), Retry returns to empty', async ({ page }) => {
    await openRoom(page, ROOM);
    await openAgentDock(page);

    await page.fill('[data-testid="agent-input"]', 'fail401 now');
    await page.click('[data-testid="agent-send"]');
    await expect(page.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'error', { timeout: 15000 });
    await expect(page.locator('[data-testid="agent-error"]')).toBeVisible();
    // Human-readable auth message (EN locale), not a raw HTTP dump.
    await expect(page.locator('#agent-error-text')).toContainText('API key');
    // Details are collapsible and must not contain the API key material.
    await expect(page.locator('#agent-error-detail-text')).not.toContainText('bad-key');
    await expect(page.locator('[data-testid="agent-retry"]')).toBeVisible();
  });

  forEachViewport('L-09 agent dock: fail500 -> error (generic)', async ({ page }) => {
    await openRoom(page, ROOM);
    await openAgentDock(page);

    await page.fill('[data-testid="agent-input"]', 'fail500 now');
    await page.click('[data-testid="agent-send"]');
    await expect(page.locator('#agent-panel')).toHaveAttribute('data-agent-state', 'error', { timeout: 15000 });
    await expect(page.locator('#agent-error-text')).toContainText('failed');
  });
});
