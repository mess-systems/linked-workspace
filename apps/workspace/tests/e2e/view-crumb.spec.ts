// SPDX-License-Identifier: AGPL-3.0-only
// A2: the view crumb truncates long names with an ellipsis, the full
// "name (id)" is in the tooltip, and the option label uses a single space.
import { expect, request, test } from '@playwright/test';
import { BASE, openRoom } from './helpers.js';

const ROOM = 'a2-room';
const LONG_NAME = 'A very long view name that must be truncated in the top bar crumb';

test.beforeAll(async () => {
  const ctx = await request.newContext({ baseURL: BASE });
  const res = await ctx.post(`/api/models/${ROOM}/save`, {
    data: {
      project: {
        name: 'a2',
        elements: [
          { id: 'analyst', type: 'BUSINESS_ACTOR', name: 'Analyst' },
          { id: 'api', type: 'APPLICATION_COMPONENT', name: 'API' },
          { id: 'db', type: 'SYSTEM_SOFTWARE', name: 'DB' },
        ],
        relations: [],
        views: [
          {
            id: 'default',
            name: 'Default View',
            viewNodes: [
              { elementId: 'analyst', x: 200, y: 200 },
              { elementId: 'api', x: 460, y: 200 },
              { elementId: 'db', x: 720, y: 200 },
            ],
            viewEdges: [],
          },
          { id: 'long-view', name: LONG_NAME, viewNodes: [], viewEdges: [] },
        ],
      },
    },
  });
  expect(res.ok()).toBe(true);
  await ctx.dispose();
});

test('A2 long view name is truncated, tooltip keeps full name (id), single space in option', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRoom(page, ROOM);
  // Switch to the long-named view via the hook (same path as the select).
  await page.evaluate(() => {
    const w = window as unknown as { __lw: { collab: { selectView: (id: string) => void } } };
    w.__lw.collab.selectView('long-view');
  });
  const sel = page.locator('#view-select');
  await expect(sel).toHaveValue('long-view');
  // Truncation: rendered text is clipped (scrollWidth > clientWidth) and the
  // ellipsis style is active.
  const metrics = await sel.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      width: el.getBoundingClientRect().width,
      textOverflow: cs.textOverflow,
      whiteSpace: cs.whiteSpace,
      overflow: cs.overflow,
      maxWidth: cs.maxWidth,
    };
  });
  expect(metrics.textOverflow).toBe('ellipsis');
  expect(metrics.whiteSpace).toBe('nowrap');
  expect(['hidden', 'clip']).toContain(metrics.overflow);
  // The select is capped at its max-width, so a long name is visually clipped.
  expect(metrics.width).toBeLessThanOrEqual(180);
  // Tooltip carries the full "name (id)".
  await expect(sel).toHaveAttribute('title', `${LONG_NAME} (long-view)`);
  // Option label uses exactly one space before the id.
  const optText = await sel.locator('option[value="long-view"]').textContent();
  expect(optText).toBe(`${LONG_NAME} (long-view)`);
  expect(optText).not.toContain('  ');
});
